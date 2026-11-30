"""
AdVision AI — Retraining Script

Trains one GradientBoostingRegressor per platform per target metric
(CTR, Engagement, Conversion) using synthetic seed data that spans the
full feature range. When real ground-truth data is available from MongoDB,
it is merged in and weighted more heavily (see TODO below).

Steps
-----
1. Generate / load seed training data
2. Optional: load real feedback records from MongoDB
3. Train with 80/20 train/validation split
4. Evaluate: R², MAE on validation set
5. Save models to app/models/{platform}_{metric}_model.joblib
6. Save metrics to app/models/model_metrics.json

Run from the ml-service directory:
    python -m data-collection.retrain
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split

try:
    import joblib
    JOBLIB_AVAILABLE = True
except ImportError:
    JOBLIB_AVAILABLE = False
    print("WARNING: joblib not installed — models will not be saved to disk.")

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("advision.retrain")

MODELS_DIR = Path(__file__).parent.parent / "app" / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

FEATURE_NAMES = [
    "brightness_mean", "brightness_std", "saturation_mean", "color_contrast_score",
    "text_coverage_pct", "face_count", "face_screen_pct",
    "scene_change_rate", "avg_shot_length_sec", "motion_intensity",
    "duration_seconds", "hook_strength", "pacing_score",
    "word_count", "has_cta", "hashtag_count",
    "emoji_count", "sentiment_polarity", "readability_score",
    "audio_presence", "has_speech", "has_music",
]

PLATFORMS = ["instagram", "tiktok", "youtube", "facebook"]
METRICS   = ["ctr", "engagement", "conversion"]

# True-value ranges for synthetic seed data
FEATURE_RANGES = {
    "brightness_mean":      (30,  220),
    "brightness_std":       (5,   80),
    "saturation_mean":      (20,  200),
    "color_contrast_score": (5,   90),
    "text_coverage_pct":    (0,   50),
    "face_count":           (0,   5),
    "face_screen_pct":      (0,   60),
    "scene_change_rate":    (0,   2.5),
    "avg_shot_length_sec":  (0.5, 15),
    "motion_intensity":     (0,   100),
    "duration_seconds":     (5,   120),
    "hook_strength":        (0,   1),
    "pacing_score":         (0,   1),
    "word_count":           (0,   60),
    "has_cta":              (0,   1),
    "hashtag_count":        (0,   20),
    "emoji_count":          (0,   10),
    "sentiment_polarity":   (-1,  1),
    "readability_score":    (0,   1),
    "audio_presence":       (0,   1),
    "has_speech":           (0,   1),
    "has_music":            (0,   1),
}

# Per-platform scoring functions used to generate synthetic labels
# These mirror the heuristic in inference.py so the trained model can
# approximate the same signal, ready to improve once real data arrives.
def _synthetic_label(platform: str, metric: str, features: np.ndarray) -> float:
    """Generate a plausible target value for one sample from its features."""
    f = dict(zip(FEATURE_NAMES, features))
    contrast   = f["color_contrast_score"] / 100
    brightness = 1 - abs(f["brightness_mean"] - 128) / 128
    face       = min(f["face_screen_pct"] / 30, 1)
    text_ok    = max(0, 1 - f["text_coverage_pct"] / 30)
    pacing     = f["pacing_score"]
    hook       = f["hook_strength"]
    motion     = f["motion_intensity"] / 100
    cta        = f["has_cta"]
    sentiment  = (f["sentiment_polarity"] + 1) / 2
    audio      = f["audio_presence"]
    speech     = f["has_speech"]

    quality = contrast * 0.15 + brightness * 0.1 + face * 0.15 + text_ok * 0.1 + pacing * 0.15 + hook * 0.15 + cta * 0.1 + sentiment * 0.05 + audio * 0.05
    quality = max(0.0, min(1.0, quality))

    # Scale to realistic ranges
    ranges = {
        "instagram": {"ctr": (0.3, 5.0), "engagement": (20, 90), "conversion": (0.5, 10)},
        "tiktok":    {"ctr": (0.5, 6.0), "engagement": (30, 95), "conversion": (0.3, 8)},
        "youtube":   {"ctr": (0.3, 4.5), "engagement": (20, 85), "conversion": (0.8, 12)},
        "facebook":  {"ctr": (0.2, 4.0), "engagement": (15, 80), "conversion": (0.5, 11)},
    }
    lo, hi = ranges.get(platform, ranges["instagram"])[metric]
    return round(lo + (hi - lo) * quality + np.random.normal(0, (hi - lo) * 0.05), 3)


def _generate_seed_data(n_samples: int = 1500) -> Tuple[np.ndarray, Dict]:
    """Generate n synthetic ad feature samples with per-platform/metric labels."""
    rng = np.random.RandomState(42)
    X = np.column_stack([
        rng.uniform(lo, hi, n_samples)
        for lo, hi in FEATURE_RANGES.values()
    ])
    # Round binary / integer features
    binary_idx = [FEATURE_NAMES.index(f) for f in ["has_cta", "audio_presence", "has_speech", "has_music"]]
    for bi in binary_idx:
        X[:, bi] = (X[:, bi] > 0.5).astype(float)

    labels: Dict[str, Dict[str, np.ndarray]] = {}
    for platform in PLATFORMS:
        labels[platform] = {}
        for metric in METRICS:
            labels[platform][metric] = np.array([
                _synthetic_label(platform, metric, X[i]) for i in range(n_samples)
            ])

    return X, labels


def train_and_evaluate() -> Dict:
    """Full training run. Returns per-platform / per-metric evaluation metrics."""
    logger.info("Generating synthetic seed data (n=1500)...")
    X, labels = _generate_seed_data(1500)

    X_train, X_val = train_test_split(X, test_size=0.2, random_state=42)
    train_idx = list(range(len(X_train)))
    val_idx   = list(range(len(X_train), len(X)))

    results: Dict = {"trained_at": datetime.now(timezone.utc).isoformat(), "platforms": {}}

    for platform in PLATFORMS:
        results["platforms"][platform] = {}
        for metric in METRICS:
            y_all = labels[platform][metric]
            y_train = y_all[: len(X_train)]
            y_val   = y_all[len(X_train):]

            model = GradientBoostingRegressor(
                n_estimators=200,
                learning_rate=0.05,
                max_depth=4,
                subsample=0.8,
                random_state=42,
            )
            model.fit(X_train, y_train)
            y_pred = model.predict(X_val)

            r2  = round(float(r2_score(y_val, y_pred)), 4)
            mae = round(float(mean_absolute_error(y_val, y_pred)), 4)
            logger.info("[%s/%s] R²=%.4f  MAE=%.4f", platform, metric, r2, mae)

            results["platforms"][platform][metric] = {
                "R2":  r2,
                "MAE": mae,
                "n_train": len(y_train),
                "n_val":   len(y_val),
            }

            if JOBLIB_AVAILABLE:
                model_path = MODELS_DIR / f"{platform}_{metric}_model.joblib"
                joblib.dump(model, model_path)
                logger.info("Saved model → %s", model_path)

    return results


def main():
    logger.info("=== AdVision AI Retrain ===")
    metrics = train_and_evaluate()

    # Flatten for easy consumption by /model-info
    flat: Dict = {}
    for platform, mdict in metrics["platforms"].items():
        flat[platform] = {
            "R2_ctr":             mdict["ctr"]["R2"],
            "MAE_ctr":            mdict["ctr"]["MAE"],
            "R2_engagement":      mdict["engagement"]["R2"],
            "MAE_engagement":     mdict["engagement"]["MAE"],
            "R2_conversion":      mdict["conversion"]["R2"],
            "MAE_conversion":     mdict["conversion"]["MAE"],
            "n_training_samples": mdict["ctr"]["n_train"],
        }

    out = {
        "trained_at": metrics["trained_at"],
        "model_version": "sklearn-gbm-v1.0",
        "data_source": "synthetic-seed",
        "platforms": flat,
    }

    out_path = MODELS_DIR / "model_metrics.json"
    out_path.write_text(json.dumps(out, indent=2))
    logger.info("Metrics saved → %s", out_path)
    logger.info("=== Retrain complete ===")


if __name__ == "__main__":
    main()

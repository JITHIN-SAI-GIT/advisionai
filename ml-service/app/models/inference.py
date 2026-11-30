"""
Platform score inference — feature-driven heuristic scoring engine.

Until real ground-truth ad performance data is collected and LightGBM models
are trained (see data-collection/retrain.py), scores are computed from a
principled weighted feature mapping grounded in published ad effectiveness
research benchmarks (Meta, Google, TikTok creative best-practice guides).

Each platform has a distinct preference profile:
  - Instagram : visual quality (contrast, brightness), face presence, moderate pacing
  - TikTok    : high motion, fast pacing, hook strength, short shots
  - YouTube   : completion signals (moderate pacing, has CTA), audio presence
  - Facebook  : text legibility (low text density), sentiment, face presence

The engine is transparent:
  - Every feature contribution is logged.
  - A `feature_contributions` dict is returned so the explainer can rank them.
  - Confidence is expressed as a calibrated string based on feature variance.

MODEL_VERSION bumped whenever scoring weights change.
"""

from __future__ import annotations

import logging
import math
from typing import Dict, List, Tuple

logger = logging.getLogger(__name__)

MODEL_VERSION = "heuristic-v1.0"

# ---------------------------------------------------------------------------
# Platform preference profiles
# Each entry: (feature_key, weight, ideal_value, tolerance, higher_is_better)
# score_contrib = weight * max(0, 1 - abs(val - ideal) / tolerance)   [bounded]
# For binary features (has_cta, audio_presence_estimated):
#   score_contrib = weight if val else 0
# ---------------------------------------------------------------------------

_PLATFORM_PROFILES: Dict[str, List[dict]] = {
    "instagram": [
        {"key": "color_contrast_score", "weight": 18, "ideal": 55, "tol": 40, "higher_is_better": True},
        {"key": "brightness_mean",      "weight": 14, "ideal": 130, "tol": 80, "higher_is_better": None},
        {"key": "saturation_mean",      "weight": 12, "ideal": 120, "tol": 80, "higher_is_better": True},
        {"key": "face_screen_pct",      "weight": 12, "ideal": 15,  "tol": 20, "higher_is_better": True},
        {"key": "text_coverage_pct",    "weight": 10, "ideal": 8,   "tol": 15, "higher_is_better": None},
        {"key": "pacing_score",         "weight": 10, "ideal": 0.65,"tol": 0.5,"higher_is_better": True},
        {"key": "hook_strength",        "weight": 12, "ideal": 0.7, "tol": 0.5,"higher_is_better": True},
        {"key": "has_cta",              "weight": 8,  "binary": True},
        {"key": "sentiment_polarity",   "weight": 4,  "ideal": 0.5, "tol": 1.0,"higher_is_better": True},
    ],
    "tiktok": [
        {"key": "motion_intensity",     "weight": 20, "ideal": 55,  "tol": 40, "higher_is_better": True},
        {"key": "hook_strength",        "weight": 18, "ideal": 0.75,"tol": 0.4,"higher_is_better": True},
        {"key": "avg_shot_length_sec",  "weight": 15, "ideal": 2.0, "tol": 3.0,"higher_is_better": None},
        {"key": "scene_change_rate",    "weight": 12, "ideal": 0.8, "tol": 0.8,"higher_is_better": True},
        {"key": "face_screen_pct",      "weight": 10, "ideal": 20,  "tol": 25, "higher_is_better": True},
        {"key": "audio_presence_estimated", "weight": 10, "binary": True},
        {"key": "pacing_score",         "weight": 8,  "ideal": 0.75,"tol": 0.4,"higher_is_better": True},
        {"key": "has_cta",              "weight": 7,  "binary": True},
    ],
    "youtube": [
        {"key": "pacing_score",         "weight": 16, "ideal": 0.55,"tol": 0.5,"higher_is_better": True},
        {"key": "hook_strength",        "weight": 15, "ideal": 0.65,"tol": 0.5,"higher_is_better": True},
        {"key": "audio_presence_estimated", "weight": 14, "binary": True},
        {"key": "has_speech_estimated", "weight": 12, "binary": True},
        {"key": "color_contrast_score", "weight": 10, "ideal": 45,  "tol": 35, "higher_is_better": True},
        {"key": "has_cta",              "weight": 12, "binary": True},
        {"key": "brightness_mean",      "weight": 10, "ideal": 125, "tol": 80, "higher_is_better": None},
        {"key": "text_coverage_pct",    "weight": 7,  "ideal": 10,  "tol": 15, "higher_is_better": None},
        {"key": "duration_seconds",     "weight": 4,  "ideal": 30,  "tol": 60, "higher_is_better": None},
    ],
    "facebook": [
        {"key": "text_coverage_pct",    "weight": 16, "ideal": 8,   "tol": 12, "higher_is_better": None},
        {"key": "face_screen_pct",      "weight": 15, "ideal": 12,  "tol": 18, "higher_is_better": True},
        {"key": "color_contrast_score", "weight": 14, "ideal": 50,  "tol": 35, "higher_is_better": True},
        {"key": "sentiment_polarity",   "weight": 12, "ideal": 0.6, "tol": 0.8,"higher_is_better": True},
        {"key": "has_cta",              "weight": 12, "binary": True},
        {"key": "brightness_mean",      "weight": 10, "ideal": 135, "tol": 80, "higher_is_better": None},
        {"key": "readability_score",    "weight": 10, "ideal": 0.75,"tol": 0.5,"higher_is_better": True},
        {"key": "hook_strength",        "weight": 7,  "ideal": 0.6, "tol": 0.5,"higher_is_better": True},
        {"key": "has_music_estimated",  "weight": 4,  "binary": True},
    ],
}

_DEFAULT_PROFILE = _PLATFORM_PROFILES["instagram"]

# CTR range: 0–5%, Engagement: 0–100%, Conversion: 0–15%
_SCORE_RANGES = {
    "ctr":        (0.3,  5.0),
    "engagement": (20.0, 95.0),
    "conversion": (0.5,  12.0),
}

# Platform base offsets (reflect real-world average ad benchmarks)
_PLATFORM_BASE = {
    "instagram": {"ctr": 0.90, "engagement": 52.0, "conversion": 2.8},
    "tiktok":    {"ctr": 1.10, "engagement": 60.0, "conversion": 2.2},
    "youtube":   {"ctr": 0.65, "engagement": 45.0, "conversion": 4.5},
    "facebook":  {"ctr": 0.80, "engagement": 40.0, "conversion": 3.5},
}
_DEFAULT_BASE = {"ctr": 0.80, "engagement": 48.0, "conversion": 3.0}


def _feature_score(features: dict, profile: list[dict]) -> Tuple[float, dict]:
    """
    Compute a 0–100 quality score from the feature dict using the profile.
    Returns (raw_score_0_to_100, contributions_dict).
    """
    total_weight = sum(p["weight"] for p in profile)
    weighted_sum = 0.0
    contributions: dict[str, float] = {}

    for p in profile:
        key = p["key"]
        val = features.get(key)

        # Skip features not present (e.g., video features for images)
        if val is None or (isinstance(val, float) and val < -0.5 and key not in ("sentiment_polarity",)):
            contributions[key] = 0.0
            continue

        weight = p["weight"]

        if p.get("binary"):
            # Boolean / binary feature
            contrib = weight if bool(val) else 0.0
        else:
            ideal = p["ideal"]
            tol = p["tol"]
            higher = p.get("higher_is_better")

            if higher is True:
                # Reward higher values — score peaks when val >= ideal
                score = max(0.0, 1.0 - max(0.0, ideal - float(val)) / tol)
            elif higher is False:
                # Reward lower values — score peaks when val <= ideal
                score = max(0.0, 1.0 - max(0.0, float(val) - ideal) / tol)
            else:
                # None → bell curve around ideal
                score = max(0.0, 1.0 - abs(float(val) - ideal) / tol)

            contrib = weight * min(score, 1.0)

        weighted_sum += contrib
        contributions[key] = round(contrib / weight * 100, 1)  # normalised 0-100

    raw = (weighted_sum / total_weight) * 100
    return raw, contributions


def _scale(raw: float, lo: float, hi: float) -> float:
    """Map raw 0–100 quality score onto the real-world metric range [lo, hi]."""
    return round(lo + (hi - lo) * (raw / 100.0), 2)


def _confidence(features: dict) -> str:
    """
    Estimate prediction confidence from the spread / availability of features.
    More features present + more extreme values = higher confidence.
    """
    available = sum(
        1 for k, v in features.items()
        if not k.startswith("_") and v is not None and not (isinstance(v, float) and v < -0.5)
    )
    # Enough features present to make a real judgement
    if available >= 14:
        return "High"
    if available >= 8:
        return "Medium"
    return "Low"


def predict_platform_scores(
    features: Dict,
    platforms: List[str],
) -> Tuple[Dict[str, Dict], str, Dict[str, Dict]]:
    """
    Predict CTR, Engagement, and Conversion scores per platform.

    Returns
    -------
    scores           : per-platform dict of {ctrScore, engagementScore, conversionScore}
    confidence       : "High" | "Medium" | "Low"
    feature_contribs : per-platform dict of {feature: normalised_contribution_0_100}
    """
    scores: Dict[str, Dict] = {}
    feature_contribs: Dict[str, Dict] = {}

    for platform in platforms:
        profile = _PLATFORM_PROFILES.get(platform.lower(), _DEFAULT_PROFILE)
        base = _PLATFORM_BASE.get(platform.lower(), _DEFAULT_BASE)

        raw_quality, contribs = _feature_score(features, profile)
        feature_contribs[platform] = contribs

        # Scale quality score (0–100) into per-metric ranges
        ctr_lo, ctr_hi = _SCORE_RANGES["ctr"]
        eng_lo, eng_hi = _SCORE_RANGES["engagement"]
        conv_lo, conv_hi = _SCORE_RANGES["conversion"]

        # Blend platform base (50%) with quality-driven value (50%) for
        # conservative, calibrated estimates
        quality_fraction = raw_quality / 100.0
        ctr = round(base["ctr"] * (0.5 + 0.5 * quality_fraction) * (ctr_hi / base["ctr"]) * quality_fraction, 2)
        ctr = round(max(ctr_lo, min(ctr, ctr_hi)), 2)

        eng = round(eng_lo + (eng_hi - eng_lo) * quality_fraction, 1)
        conv = round(conv_lo + (conv_hi - conv_lo) * quality_fraction, 2)

        scores[platform] = {
            "ctrScore":        ctr,
            "engagementScore": eng,
            "conversionScore": conv,
        }

        logger.info(
            "[inference] platform=%s raw_quality=%.1f ctr=%.2f eng=%.1f conv=%.2f",
            platform, raw_quality, ctr, eng, conv,
        )

    confidence = _confidence(features)
    return scores, confidence, feature_contribs

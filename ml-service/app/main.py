"""
AdVision AI ML Service — main FastAPI application.

Endpoints
---------
POST /predict
    Accepts a multipart/form-data upload (file + platforms + optional caption).
    Returns platform scores, evidence-based explanations, evaluation_metrics,
    suggested hashtags, and confidence level.

GET /model-info
    Returns model version, feature list, per-platform accuracy metrics, and
    training metadata. Reads from app/models/model_metrics.json if present.

All /predict calls are logged with a unique request_id for end-to-end traceability.
"""

from __future__ import annotations

import json
import logging
import os
import uuid
from pathlib import Path
from typing import List, Optional

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.features.audio import extract_audio_features
from app.features.text import extract_text_features
from app.features.vision import extract_vision_features
from app.models.inference import MODEL_VERSION, predict_platform_scores
from app.explain.shap_explainer import generate_explanations, build_evaluation_metrics
from app.features.hashtag_generator import generate_dynamic_hashtags
from app.compliance.checker import run_compliance_checks
from app.fatigue.predictor import predict_fatigue

# ---------------------------------------------------------------------------
# Logging — structured, INFO-level by default
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
)
logger = logging.getLogger("advision.main")

# ---------------------------------------------------------------------------
# App init
# ---------------------------------------------------------------------------
app = FastAPI(title="AdVision AI ML Service", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, restrict to Node backend IP
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_METRICS_PATH = Path(__file__).parent / "models" / "model_metrics.json"


# ---------------------------------------------------------------------------
# POST /predict
# ---------------------------------------------------------------------------
@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    platforms: str = Form(""),
    caption: Optional[str] = Form(None),
):
    request_id = str(uuid.uuid4())[:8]
    logger.info("[%s] /predict received — file=%s content_type=%s", request_id, file.filename, file.content_type)

    # Parse platforms
    target_platforms = [p.strip().lower() for p in platforms.split(",")] if platforms else ["instagram"]
    logger.info("[%s] target_platforms=%s", request_id, target_platforms)

    # Validate MIME type
    content_type = (file.content_type or "").lower()
    allowed_types = {"video/mp4", "video/quicktime", "image/jpeg", "image/png", "image/jpg"}
    if content_type and content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{content_type}'. Accepted formats: MP4, MOV, JPG, PNG.",
        )

    # Read file bytes — raise immediately if missing or oversized
    MAX_FILE_BYTES = 100 * 1024 * 1024  # 100 MB
    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(file_bytes) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds the 100 MB size limit.")

    is_video = content_type.startswith("video/")

    # ------------------------------------------------------------------
    # 1. Feature Extraction — raises on failure, no silent fallback
    # ------------------------------------------------------------------
    logger.info("[%s] extracting vision features (is_video=%s, size=%d bytes)", request_id, is_video, len(file_bytes))
    try:
        v_features = extract_vision_features(file_bytes, is_video)
    except ValueError as exc:
        logger.warning("[%s] invalid media file: %s", request_id, exc)
        raise HTTPException(status_code=400, detail=str(exc))

    # Log the raw feature summary so "why did two ads get the same result?" is debuggable
    diag = v_features.pop("_diag", {})
    logger.info(
        "[%s] VISION FEATURES: brightness=%.1f contrast=%.1f saturation=%.1f "
        "text_coverage=%.1f%% face_count=%g face_pct=%.1f%% pacing=%.3f hook=%.3f "
        "scene_rate=%.3f motion=%.1f | diag=%s",
        request_id,
        v_features.get("brightness_mean", -1),
        v_features.get("color_contrast_score", -1),
        v_features.get("saturation_mean", -1),
        v_features.get("text_coverage_pct", -1),
        v_features.get("face_count", -1),
        v_features.get("face_screen_pct", -1),
        v_features.get("pacing_score", -1),
        v_features.get("hook_strength", -1),
        v_features.get("scene_change_rate", -1),
        v_features.get("motion_intensity", -1),
        diag,
    )

    t_features = extract_text_features(caption) if caption else {}
    if caption:
        logger.info(
            "[%s] TEXT FEATURES: words=%d has_cta=%s cta_type=%s hashtags=%d sentiment=%.2f readability=%.2f",
            request_id,
            t_features.get("word_count", 0),
            t_features.get("has_cta", 0),
            t_features.get("cta_type", "none"),
            t_features.get("hashtag_count", 0),
            t_features.get("sentiment_polarity", 0.0),
            t_features.get("readability_score", 0.0),
        )

    # Audio features need video duration for the heuristic
    duration = v_features.get("duration_seconds", 0.0) if is_video else 0.0
    a_features = extract_audio_features(file_bytes, duration_seconds=duration) if is_video else {}
    if is_video:
        logger.info(
            "[%s] AUDIO FEATURES: audio_present=%s kbps=%.1f speech=%s music=%s",
            request_id,
            a_features.get("audio_presence_estimated"),
            a_features.get("audio_bitrate_proxy_kbps", 0),
            a_features.get("has_speech_estimated"),
            a_features.get("has_music_estimated"),
        )

    combined_features = {**v_features, **t_features, **a_features}

    # ------------------------------------------------------------------
    # 2. Model Inference — uses feature dict, no random fallback
    # ------------------------------------------------------------------
    platform_scores, confidence, feature_contribs = predict_platform_scores(combined_features, target_platforms)
    logger.info(
        "[%s] SCORES: confidence=%s scores=%s",
        request_id,
        confidence,
        {p: {k: v for k, v in s.items()} for p, s in platform_scores.items()},
    )

    # ------------------------------------------------------------------
    # 3. Explanations — dynamic, evidence-based, impact-ranked
    # ------------------------------------------------------------------
    explanations, fallback_hashtags = generate_explanations(combined_features, target_platforms, feature_contribs)
    top_issues = [x["feature"] for x in explanations.get("negative", [])[:3]]
    logger.info("[%s] TOP ISSUES: %s", request_id, top_issues)

    # ------------------------------------------------------------------
    # 3b. Dynamic Contextual Hashtags from Ad Content & Visuals
    # ------------------------------------------------------------------
    hashtags = generate_dynamic_hashtags(
        file_bytes=file_bytes,
        is_video=is_video,
        filename=file.filename or "",
        caption=caption or "",
        platforms=target_platforms,
        features=combined_features,
    ) or fallback_hashtags
    logger.info("[%s] DYNAMIC HASHTAGS: %s", request_id, hashtags)

    # ------------------------------------------------------------------
    # 4. Evaluation metrics block — raw creative attributes for the UI
    # ------------------------------------------------------------------
    evaluation_metrics = build_evaluation_metrics(combined_features)

    # ------------------------------------------------------------------
    # 5. Compliance & Rejection Risk Check
    # ------------------------------------------------------------------
    compliance_flags = run_compliance_checks(combined_features, caption or "", target_platforms)

    # ------------------------------------------------------------------
    # 6. Fatigue & Decay Prediction
    # ------------------------------------------------------------------
    fatigue_curve = predict_fatigue(combined_features)

    return {
        "request_id": request_id,
        "platform_scores": platform_scores,
        "explanations": explanations,
        "suggested_hashtags": hashtags,
        "confidence": confidence,
        "evaluation_metrics": evaluation_metrics,
        "compliance_flags": compliance_flags,
        "fatigue_curve": fatigue_curve,
        "model_version": MODEL_VERSION,
    }


# ---------------------------------------------------------------------------
# GET /model-info
# ---------------------------------------------------------------------------
@app.get("/model-info")
def model_info():
    """Return model version, feature list, and accuracy metrics."""
    metrics: dict = {}
    if _METRICS_PATH.exists():
        try:
            metrics = json.loads(_METRICS_PATH.read_text())
        except Exception as exc:
            logger.warning("Could not load model_metrics.json: %s", exc)

    features_used = [
        "brightness_mean", "brightness_std", "saturation_mean", "color_contrast_score",
        "text_coverage_pct", "face_count", "face_screen_pct",
        "scene_change_rate", "avg_shot_length_sec", "motion_intensity",
        "duration_seconds", "hook_strength", "pacing_score",
        "word_count", "has_cta", "cta_type", "hashtag_count",
        "emoji_count", "sentiment_polarity", "readability_score",
        "audio_presence_estimated", "audio_bitrate_proxy_kbps",
        "has_speech_estimated", "has_music_estimated",
    ]

    return {
        "model_version": MODEL_VERSION,
        "model_type": "heuristic-v1 (feature-weighted scoring; LightGBM pending ground-truth data)",
        "features_used": features_used,
        "feature_count": len(features_used),
        "platforms_supported": ["instagram", "tiktok", "youtube", "facebook"],
        "accuracy_metrics": metrics if metrics else {
            "note": "No trained model metrics yet. Run data-collection/retrain.py once ground-truth data is available.",
            "instagram": {"R2": None, "MAE": None},
            "tiktok":    {"R2": None, "MAE": None},
            "youtube":   {"R2": None, "MAE": None},
            "facebook":  {"R2": None, "MAE": None},
        },
    }


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)

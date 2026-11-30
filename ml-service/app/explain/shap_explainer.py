"""
Dynamic SHAP-style explanation generator.

Generates evidence-based, per-ad explanations from the actual extracted
feature dict and the per-platform feature contribution scores from inference.

Design principles
-----------------
1. Every explanation references the *actual measured value* — never generic copy.
2. "What to fix" items are ranked by descending penalty magnitude so the
   highest-impact issue is always listed first.
3. Platform-specific hashtags are generated from detected content signals.
4. A `shap_contributions` dict is returned for the /predict response so
   frontend can display feature importance.
"""

from __future__ import annotations

import logging
import math
from typing import Dict, List, Tuple, Any

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Thresholds used to classify features as good / warn / bad
# These are used both for explanation generation and the evaluation_metrics block.
# ---------------------------------------------------------------------------

THRESHOLDS: Dict[str, Dict] = {
    "brightness_mean": {
        "label": "Brightness",
        "unit": "/255",
        "good": (90, 210),   # (lo, hi) inclusive
        "good_note": "Good exposure for mobile screens.",
        "low_problem": "Ad appears too dark (brightness {val}/255) — may underperform on mobile in bright environments.",
        "low_fix": "Increase exposure by +20–30% or add a light overlay to lift the visual.",
        "high_problem": "Ad appears overexposed (brightness {val}/255) — washed-out visuals reduce perceived quality.",
        "high_fix": "Reduce exposure slightly or add a subtle vignette to add depth.",
    },
    "color_contrast_score": {
        "label": "Color Contrast",
        "unit": "/100",
        "good": (30, 100),
        "good_note": "Strong color contrast — text and subjects stand out clearly.",
        "low_problem": "Low color contrast score ({val}/100) — visuals may blend together on small screens.",
        "low_fix": "Increase color separation between foreground and background, or use a stronger accent color.",
    },
    "text_coverage_pct": {
        "label": "On-screen Text Coverage",
        "unit": "% of frame",
        "good": (0, 20),
        "good_note": "Text density is appropriate — not overcrowding the visual.",
        "high_problem": "On-screen text covers {val:.1f}% of the frame — hurts mobile legibility and may trigger platform text-heavy penalties.",
        "high_fix": "Reduce text density or split copy across multiple frames. Keep text to <20% of frame area.",
    },
    "face_screen_pct": {
        "label": "Face Screen-time",
        "unit": "% of frame",
        "good": (5, 40),
        "good_note": "Human face presence is at a good level — drives emotional connection.",
        "low_problem": "Very low face presence ({val:.1f}% of frame) — ads with human faces typically achieve 23–38% higher recall.",
        "low_fix": "Add a presenter, customer, or close-up face shot early in the creative.",
        "high_problem": "Face fills {val:.1f}% of frame — may feel too close or claustrophobic on small screens.",
        "high_fix": "Zoom out slightly to give the subject more breathing room.",
    },
    "pacing_score": {
        "label": "Pacing Score",
        "unit": "/1.0",
        "good": (0.45, 1.0),
        "good_note": "Good pacing — cuts and motion are well-balanced for viewer retention.",
        "low_problem": "Pacing score is low ({val:.2f}/1.0) — the ad feels slow or static, risking early drop-off.",
        "low_fix": "Add more scene cuts, increase motion energy, or shorten the overall runtime.",
    },
    "hook_strength": {
        "label": "Hook Strength (first 3 sec)",
        "unit": "/1.0",
        "good": (0.5, 1.0),
        "good_note": "Strong opening hook — captures attention in the critical first 3 seconds.",
        "low_problem": "Hook strength is {val:.2f}/1.0 — the first 3 seconds lack visual energy, motion, or face presence.",
        "low_fix": "Lead with your most visually impactful moment, a face, or fast motion in the opening 3 seconds.",
    },
    "scene_change_rate": {
        "label": "Scene-change Rate",
        "unit": "cuts/sec",
        "good": (0.2, 1.5),
        "good_note": "Scene-change rate is in the optimal range for social video.",
        "low_problem": "Only {val:.2f} cuts/sec — very slow pacing risks viewer drop-off after 3–5 seconds.",
        "low_fix": "Add more scene variety or use faster cuts to maintain visual interest.",
        "high_problem": "Scene changes at {val:.2f} cuts/sec — too rapid and may feel disorienting.",
        "high_fix": "Slow down the cut rate to 0.3–1.0 cuts/sec to let visuals breathe.",
        "skip_if_image": True,
    },
    "motion_intensity": {
        "label": "Motion Intensity",
        "unit": "/100",
        "good": (10, 70),
        "good_note": "Good motion level — visually engaging without being distracting.",
        "low_problem": "Very low motion ({val:.1f}/100) — the video feels static, which may lose mobile viewers early.",
        "low_fix": "Add kinetic elements: camera movement, subject motion, animated overlays, or faster cuts.",
        "high_problem": "Extremely high motion ({val:.1f}/100) — may cause visual fatigue and hurt message retention.",
        "high_fix": "Slow down the most frantic sections; motion should emphasise, not overwhelm.",
        "skip_if_image": True,
    },
    "has_cta": {
        "label": "Call-to-Action",
        "unit": "",
        "binary": True,
        "present_note": "Clear call-to-action detected in caption copy.",
        "absent_problem": "No call-to-action found in caption — ads without CTAs have significantly lower conversion rates.",
        "absent_fix": "Add a direct CTA such as 'Shop now', 'Learn more', or 'Subscribe' to your caption or overlay.",
    },
    "audio_presence_estimated": {
        "label": "Audio Presence",
        "unit": "",
        "binary": True,
        "present_note": "Audio track detected — ads with sound achieve higher completion on TikTok and YouTube.",
        "absent_problem": "No audio track detected — muted ads perform significantly worse on TikTok and YouTube.",
        "absent_fix": "Add background music or voiceover. Ensure audio mix is at –14 LUFS for platform normalisation.",
        "skip_if_image": True,
    },
    "readability_score": {
        "label": "Caption Readability",
        "unit": "/1.0",
        "good": (0.55, 1.0),
        "good_note": "Caption text is clear and easy to read.",
        "low_problem": "Caption readability score is {val:.2f}/1.0 — sentences may be too long or words too complex.",
        "low_fix": "Simplify language: aim for Grade 6–8 reading level, shorter sentences, and common vocabulary.",
    },
    "sentiment_polarity": {
        "label": "Caption Sentiment",
        "unit": "(-1 neg → +1 pos)",
        "good": (0.2, 1.0),
        "good_note": "Positive sentiment detected — aligns with high-performing ad copy patterns.",
        "low_problem": "Caption sentiment is neutral or negative ({val:.2f}) — positive framing drives better engagement.",
        "low_fix": "Rephrase copy to emphasise benefits, outcomes, and positive emotional triggers.",
    },
}

# ---------------------------------------------------------------------------
# Platform hashtag pools keyed by detected signals
# ---------------------------------------------------------------------------

_HASHTAG_POOLS = {
    "face":    ["#PeopleFirst", "#HumanConnection", "#FaceOfTheBrand"],
    "video":   ["#VideoAd", "#ShortFormVideo", "#ContentCreator"],
    "cta_buy": ["#ShopNow", "#GetYours", "#LimitedOffer"],
    "cta_learn": ["#LearnMore", "#DiscoverMore", "#Explore"],
    "cta_engage": ["#JoinUs", "#CommunityFirst", "#Engage"],
    "cta_urgency": ["#LimitedTime", "#DontMiss", "#ActNow"],
    "high_motion": ["#FastCuts", "#DynamicContent", "#HighEnergy"],
    "music": ["#MusicVibes", "#SoundOn"],
    "bright": ["#BoldVisuals", "#HighContrast", "#StandOut"],
    "default": ["#DigitalMarketing", "#AdPerformance", "#SocialMediaAds", "#GrowthMarketing", "#CreativeStrategy"],
}


def _classify_feature(key: str, val: Any, is_video: bool) -> Tuple[str, float]:
    """
    Return ('good' | 'warn_low' | 'warn_high' | 'ok', penalty_magnitude).
    penalty_magnitude is 0 for good/ok, positive float for warnings (higher = worse).
    """
    spec = THRESHOLDS.get(key)
    if spec is None:
        return "ok", 0.0

    if spec.get("skip_if_image") and not is_video:
        return "ok", 0.0

    if spec.get("binary"):
        return ("good", 0.0) if bool(val) else ("warn_low", 18.0)

    if val is None or (isinstance(val, float) and val < -0.5):
        return "ok", 0.0

    lo, hi = spec["good"]
    fval = float(val)

    if fval < lo:
        penalty = (lo - fval) / (lo if lo != 0 else 1.0) * 20.0
        return "warn_low", min(penalty, 30.0)
    if fval > hi:
        penalty = (fval - hi) / (hi if hi != 0 else 1.0) * 15.0
        return "warn_high", min(penalty, 25.0)
    return "good", 0.0


def _render(template: str, val: Any) -> str:
    try:
        return template.format(val=val)
    except Exception:
        return template


def generate_explanations(
    features: Dict,
    platforms: List[str],
    feature_contribs: Dict[str, Dict] | None = None,
) -> Tuple[Dict[str, Any], List[str]]:
    """
    Generate evidence-based explanations from the actual feature dict.

    Returns
    -------
    explanations : dict with keys:
        "positive"           : list[str] — what's working (good features)
        "negative"           : list[dict] — {problem, fix, impact_score, feature}
                              sorted by impact_score descending
        "shap_contributions" : dict[platform, dict[feature, contribution]]
    hashtags : list[str] — platform-relevant tags based on detected signals
    """
    is_video = bool(features.get("is_video", False))
    positive: List[str] = []
    negative: List[dict] = []

    for key, spec in THRESHOLDS.items():
        val = features.get(key)
        if val is None:
            continue

        status, penalty = _classify_feature(key, val, is_video)

        if status == "good":
            note = spec.get("good_note") or spec.get("present_note") or ""
            if note:
                label = spec["label"]
                # Add the actual value to the positive note for specificity
                if not spec.get("binary") and val is not None:
                    unit = spec.get("unit", "")
                    note_with_val = f"{label}: {val:.2f}{unit} — {note}" if isinstance(val, float) else f"{label}: {val}{unit} — {note}"
                    positive.append(note_with_val)
                else:
                    positive.append(f"{label} — {note}")

        elif status == "warn_low":
            if spec.get("binary"):
                problem = spec.get("absent_problem", f"{spec['label']} not detected.")
                fix = spec.get("absent_fix", "Consider adding this element.")
            else:
                problem = _render(spec.get("low_problem", f"{spec['label']} is too low."), val)
                fix = spec.get("low_fix", "Increase this attribute.")
            negative.append({"problem": problem, "fix": fix, "impact_score": round(penalty, 1), "feature": key})

        elif status == "warn_high":
            problem = _render(spec.get("high_problem", f"{spec['label']} is too high."), val)
            fix = spec.get("high_fix", "Reduce this attribute.")
            negative.append({"problem": problem, "fix": fix, "impact_score": round(penalty, 1), "feature": key})

    # Sort negatives by impact_score descending (highest impact first)
    negative.sort(key=lambda x: x["impact_score"], reverse=True)

    # Cap at 5 most impactful items for readability
    negative = negative[:5]

    # Generate hashtags from detected signals
    hashtags = _build_hashtags(features, is_video, platforms)

    result = {
        "positive": positive if positive else ["Creative features extracted — no clear strengths detected above threshold."],
        "negative": negative if negative else [{"problem": "No major issues detected.", "fix": "Creative looks solid — consider A/B testing variations.", "impact_score": 0.0, "feature": "none"}],
        "shap_contributions": feature_contribs or {},
    }

    logger.info(
        "[explain] positives=%d negatives=%d top_issue=%s",
        len(result["positive"]),
        len(result["negative"]),
        result["negative"][0]["feature"] if result["negative"] else "none",
    )

    return result, hashtags


def _build_hashtags(features: dict, is_video: bool, platforms: list[str]) -> list[str]:
    """Build a relevant, dynamic hashtag set from the detected feature signals."""
    try:
        from app.features.hashtag_generator import generate_dynamic_hashtags
        return generate_dynamic_hashtags(
            is_video=is_video,
            platforms=platforms,
            features=features,
        )
    except Exception as e:
        logger.warning("[shap_explainer] Dynamic hashtag generation error: %s", e)
        tags = []
        if is_video:
            tags += ["#VideoAd", "#ContentCreator"]
        if features.get("face_screen_pct", 0) > 5:
            tags += ["#LifestyleContent", "#RealPeople"]
        tags += ["#ExploreDaily", "#BrandSpotlight", "#CreativeInspo"]
        return tags[:8]


def build_evaluation_metrics(features: Dict) -> Dict[str, Any]:
    """
    Build the flat evaluation_metrics block for the API response.
    These are the actual measured creative attributes, user-readable.
    """
    is_video = bool(features.get("is_video", False))

    def _fmt(val, fmt=".1f", unit=""):
        if val is None or (isinstance(val, float) and val < -0.5):
            return "N/A (image)"
        try:
            return f"{float(val):{fmt}}{unit}"
        except Exception:
            return str(val)

    def _status(key, val, is_vid):
        s, _ = _classify_feature(key, val, is_vid)
        return s  # 'good', 'warn_low', 'warn_high', 'ok'

    metrics: Dict[str, Any] = {
        "brightness_mean":       {"value": _fmt(features.get("brightness_mean"), ".1f", "/255"), "status": _status("brightness_mean", features.get("brightness_mean"), is_video), "label": "Brightness"},
        "color_contrast_score":  {"value": _fmt(features.get("color_contrast_score"), ".1f", "/100"), "status": _status("color_contrast_score", features.get("color_contrast_score"), is_video), "label": "Color Contrast"},
        "text_coverage_pct":     {"value": _fmt(features.get("text_coverage_pct"), ".1f", "% of frame"), "status": _status("text_coverage_pct", features.get("text_coverage_pct"), is_video), "label": "On-screen Text Coverage"},
        "face_screen_pct":       {"value": _fmt(features.get("face_screen_pct"), ".1f", "% of frame"), "status": _status("face_screen_pct", features.get("face_screen_pct"), is_video), "label": "Face Screen-time"},
        "pacing_score":          {"value": _fmt(features.get("pacing_score"), ".2f", "/1.0"), "status": _status("pacing_score", features.get("pacing_score"), is_video), "label": "Pacing Score"},
        "hook_strength":         {"value": _fmt(features.get("hook_strength"), ".2f", "/1.0") if is_video else "N/A (image)", "status": _status("hook_strength", features.get("hook_strength"), is_video), "label": "Hook Strength (first 3 sec)"},
        "scene_change_rate":     {"value": _fmt(features.get("scene_change_rate"), ".2f", " cuts/sec") if is_video else "N/A (image)", "status": _status("scene_change_rate", features.get("scene_change_rate"), is_video), "label": "Scene-change Rate"},
        "avg_shot_length_sec":   {"value": _fmt(features.get("avg_shot_length_sec"), ".1f", " sec") if is_video else "N/A (image)", "status": "ok", "label": "Avg Shot Length"},
        "motion_intensity":      {"value": _fmt(features.get("motion_intensity"), ".1f", "/100") if is_video else "N/A (image)", "status": _status("motion_intensity", features.get("motion_intensity"), is_video), "label": "Motion Intensity"},
        "audio_presence":        {"value": "Yes" if features.get("audio_presence_estimated") else ("No" if is_video else "N/A (image)"), "status": _status("audio_presence_estimated", features.get("audio_presence_estimated"), is_video), "label": "Audio Presence"},
        "has_cta":               {"value": "Yes" if features.get("has_cta") else "No", "status": _status("has_cta", features.get("has_cta"), is_video), "label": "Call-to-Action"},
        "caption_readability":   {"value": _fmt(features.get("readability_score"), ".2f", "/1.0"), "status": _status("readability_score", features.get("readability_score"), is_video), "label": "Caption Readability"},
        "caption_sentiment":     {"value": _fmt(features.get("sentiment_polarity"), "+.2f"), "status": _status("sentiment_polarity", features.get("sentiment_polarity"), is_video), "label": "Caption Sentiment"},
        "is_video":              {"value": "Yes" if is_video else "No", "status": "ok", "label": "Media Type"},
        "duration_seconds":      {"value": _fmt(features.get("duration_seconds"), ".1f", " sec") if is_video else "N/A (image)", "status": "ok", "label": "Duration"},
    }

    return metrics

"""
Differentiation regression tests for the AdVision AI ML pipeline.

These tests verify that the pipeline produces meaningfully DIFFERENT outputs
for ads with genuinely different creative attributes.

Run:
    cd ml-service
    python -m pytest app/tests/test_differentiation.py -v

If any test fails it means the pipeline has regressed to identical-output
behaviour — investigate inference.py and shap_explainer.py immediately.
"""

from __future__ import annotations

import sys
import os

# Allow running from the ml-service root
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

import pytest
from app.models.inference import predict_platform_scores
from app.explain.shap_explainer import generate_explanations, build_evaluation_metrics

# ---------------------------------------------------------------------------
# Synthetic feature vectors for three very different ad types
# ---------------------------------------------------------------------------

# Ad A: Bright, high-contrast, face-heavy image with CTA in caption
AD_A_BRIGHT_FACE = {
    "brightness_mean": 185.0,
    "brightness_std": 45.0,
    "saturation_mean": 150.0,
    "color_contrast_score": 72.0,
    "text_coverage_pct": 5.0,
    "face_count": 2.0,
    "face_screen_pct": 22.0,
    "scene_change_rate": -1.0,  # image
    "avg_shot_length_sec": -1.0,
    "motion_intensity": -1.0,
    "duration_seconds": -1.0,
    "hook_strength": -1.0,
    "pacing_score": 0.80,
    "is_video": False,
    # text features (from a CTA-rich caption)
    "word_count": 18,
    "char_count": 92,
    "avg_word_length": 4.8,
    "sentence_count": 2,
    "has_cta": 1,
    "cta_type": "buy",
    "hashtag_count": 5,
    "emoji_count": 2,
    "caps_ratio": 0.08,
    "question_count": 0,
    "exclamation_count": 1,
    "sentiment_polarity": 0.6,
    "readability_score": 0.78,
}

# Ad B: Dark, low-contrast, no-face image, no CTA, text-heavy
AD_B_DARK_NOFACE = {
    "brightness_mean": 45.0,
    "brightness_std": 12.0,
    "saturation_mean": 30.0,
    "color_contrast_score": 8.0,
    "text_coverage_pct": 38.0,
    "face_count": 0.0,
    "face_screen_pct": 0.0,
    "scene_change_rate": -1.0,
    "avg_shot_length_sec": -1.0,
    "motion_intensity": -1.0,
    "duration_seconds": -1.0,
    "hook_strength": -1.0,
    "pacing_score": 0.20,
    "is_video": False,
    "word_count": 45,
    "char_count": 260,
    "avg_word_length": 6.2,
    "sentence_count": 4,
    "has_cta": 0,
    "cta_type": "none",
    "hashtag_count": 0,
    "emoji_count": 0,
    "caps_ratio": 0.05,
    "question_count": 0,
    "exclamation_count": 0,
    "sentiment_polarity": -0.1,
    "readability_score": 0.30,
}

# Ad C: High-motion video with faces, hook, music, short shots
AD_C_HIGHMOTION_VIDEO = {
    "brightness_mean": 130.0,
    "brightness_std": 55.0,
    "saturation_mean": 140.0,
    "color_contrast_score": 60.0,
    "text_coverage_pct": 8.0,
    "face_count": 1.5,
    "face_screen_pct": 18.0,
    "scene_change_rate": 1.1,
    "avg_shot_length_sec": 1.8,
    "motion_intensity": 65.0,
    "duration_seconds": 15.0,
    "hook_strength": 0.78,
    "pacing_score": 0.85,
    "is_video": True,
    "word_count": 12,
    "char_count": 62,
    "avg_word_length": 4.5,
    "sentence_count": 1,
    "has_cta": 1,
    "cta_type": "engage",
    "hashtag_count": 8,
    "emoji_count": 3,
    "caps_ratio": 0.10,
    "question_count": 1,
    "exclamation_count": 2,
    "sentiment_polarity": 0.5,
    "readability_score": 0.85,
    "audio_presence_estimated": True,
    "audio_bitrate_proxy_kbps": 450.0,
    "has_speech_estimated": False,
    "has_music_estimated": True,
}

PLATFORMS = ["instagram", "tiktok", "youtube", "facebook"]
MIN_SCORE_DIFF = 5.0  # engagement must differ by at least 5 points
MIN_CTR_DIFF   = 0.3  # CTR must differ by at least 0.3%


class TestScoresDifferentiate:
    """Scores for meaningfully different ads must differ meaningfully."""

    def _scores_for(self, features):
        scores, confidence, contribs = predict_platform_scores(features, PLATFORMS)
        return scores, confidence, contribs

    def test_ad_a_outperforms_ad_b_on_engagement_instagram(self):
        scores_a, _, _ = self._scores_for(AD_A_BRIGHT_FACE)
        scores_b, _, _ = self._scores_for(AD_B_DARK_NOFACE)

        eng_a = scores_a["instagram"]["engagementScore"]
        eng_b = scores_b["instagram"]["engagementScore"]
        diff = eng_a - eng_b
        assert diff >= MIN_SCORE_DIFF, (
            f"Expected bright/face ad to score {MIN_SCORE_DIFF}+ pts higher engagement "
            f"on Instagram, got diff={diff:.1f} (A={eng_a}, B={eng_b})"
        )

    def test_ad_c_outperforms_ad_b_on_tiktok_engagement(self):
        scores_c, _, _ = self._scores_for(AD_C_HIGHMOTION_VIDEO)
        scores_b, _, _ = self._scores_for(AD_B_DARK_NOFACE)

        eng_c = scores_c["tiktok"]["engagementScore"]
        eng_b = scores_b["tiktok"]["engagementScore"]
        diff = eng_c - eng_b
        assert diff >= MIN_SCORE_DIFF, (
            f"Expected high-motion video to score {MIN_SCORE_DIFF}+ pts higher on TikTok, "
            f"got diff={diff:.1f} (C={eng_c}, B={eng_b})"
        )

    def test_ctr_differs_between_ad_a_and_ad_b(self):
        scores_a, _, _ = self._scores_for(AD_A_BRIGHT_FACE)
        scores_b, _, _ = self._scores_for(AD_B_DARK_NOFACE)

        ctr_a = scores_a["instagram"]["ctrScore"]
        ctr_b = scores_b["instagram"]["ctrScore"]
        assert abs(ctr_a - ctr_b) >= MIN_CTR_DIFF, (
            f"CTR should differ by >={MIN_CTR_DIFF}% between bright-face and dark-noface ads, "
            f"got A={ctr_a} B={ctr_b}"
        )

    def test_same_file_uploaded_twice_gives_identical_scores(self):
        """No randomness — same input must produce same output."""
        scores_1, conf_1, _ = self._scores_for(AD_A_BRIGHT_FACE)
        scores_2, conf_2, _ = self._scores_for(AD_A_BRIGHT_FACE)
        assert scores_1 == scores_2, "Same features produced different scores — randomness detected!"
        assert conf_1 == conf_2

    def test_all_platforms_differ_for_same_ad(self):
        """Different platforms should give different scores for the same ad."""
        scores, _, _ = self._scores_for(AD_C_HIGHMOTION_VIDEO)
        eng_values = [scores[p]["engagementScore"] for p in PLATFORMS]
        # At least two platforms must differ (not all identical)
        assert len(set(eng_values)) > 1, (
            f"All platforms returned identical engagement scores: {eng_values}"
        )


class TestExplanationsDifferentiate:
    """Explanations for different ads must contain different content."""

    def _explain_for(self, features):
        _, _, contribs = predict_platform_scores(features, PLATFORMS)
        expl, hashtags = generate_explanations(features, PLATFORMS, contribs)
        return expl, hashtags

    def test_negatives_differ_between_ad_a_and_ad_b(self):
        expl_a, _ = self._explain_for(AD_A_BRIGHT_FACE)
        expl_b, _ = self._explain_for(AD_B_DARK_NOFACE)

        neg_features_a = {x["feature"] for x in expl_a.get("negative", [])}
        neg_features_b = {x["feature"] for x in expl_b.get("negative", [])}
        # The top issue should not be the same for both
        assert neg_features_a != neg_features_b, (
            f"Same fix features for two very different ads: A={neg_features_a} B={neg_features_b}"
        )

    def test_ad_b_flags_brightness_or_contrast_issue(self):
        """Dark, low-contrast ad must flag one of those as a problem."""
        expl_b, _ = self._explain_for(AD_B_DARK_NOFACE)
        neg_features = [x["feature"] for x in expl_b.get("negative", [])]
        assert "brightness_mean" in neg_features or "color_contrast_score" in neg_features, (
            f"Dark ad should flag brightness/contrast issue, got: {neg_features}"
        )

    def test_ad_b_flags_cta_missing(self):
        """Ad without CTA must flag it as an issue."""
        expl_b, _ = self._explain_for(AD_B_DARK_NOFACE)
        neg_features = [x["feature"] for x in expl_b.get("negative", [])]
        assert "has_cta" in neg_features, (
            f"Ad without CTA should flag it, got: {neg_features}"
        )

    def test_negatives_are_ranked_by_impact_descending(self):
        """Impact scores must be in descending order."""
        expl_b, _ = self._explain_for(AD_B_DARK_NOFACE)
        impacts = [x["impact_score"] for x in expl_b.get("negative", [])]
        assert impacts == sorted(impacts, reverse=True), (
            f"Negatives not sorted by impact: {impacts}"
        )

    def test_explanations_reference_actual_values(self):
        """Explanation text should contain numeric references."""
        expl_b, _ = self._explain_for(AD_B_DARK_NOFACE)
        all_text = " ".join(
            x["problem"] for x in expl_b.get("negative", [])
        )
        # Should contain at least one number (the actual measured value)
        import re
        has_number = bool(re.search(r"\d+\.?\d*", all_text))
        assert has_number, f"Explanations have no numeric references: {all_text}"

    def test_hashtags_differ_between_video_and_image(self):
        _, tags_image = self._explain_for(AD_A_BRIGHT_FACE)
        _, tags_video = self._explain_for(AD_C_HIGHMOTION_VIDEO)
        assert tags_image != tags_video, "Image and video ads should get different hashtags"

    def test_hashtags_differ_across_different_ad_types(self):
        _, tags_a = self._explain_for(AD_A_BRIGHT_FACE)
        _, tags_b = self._explain_for(AD_B_DARK_NOFACE)
        _, tags_c = self._explain_for(AD_C_HIGHMOTION_VIDEO)
        assert tags_a != tags_b, "Ad A and Ad B should get different hashtags"
        assert tags_b != tags_c, "Ad B and Ad C should get different hashtags"
        assert tags_a != tags_c, "Ad A and Ad C should get different hashtags"

    def test_dynamic_hashtag_generator_differentiates_categories(self):
        from app.features.hashtag_generator import generate_dynamic_hashtags
        tags_shoes = generate_dynamic_hashtags(filename="nike_running_shoes.jpg", caption="Get 20% off running kicks", platforms=["instagram"])
        tags_food = generate_dynamic_hashtags(filename="artisan_burger_deal.png", caption="Delicious burgers at our cafe", platforms=["instagram"])
        tags_tech = generate_dynamic_hashtags(filename="smart_watch_ai_app.jpg", caption="Discover the future of tech gadgets", platforms=["instagram"])
        assert tags_shoes != tags_food
        assert tags_food != tags_tech
        assert any("kicks" in t.lower() or "sneaker" in t.lower() or "shoe" in t.lower() for t in tags_shoes)
        assert any("food" in t.lower() or "eat" in t.lower() or "burger" in t.lower() for t in tags_food)
        assert any("tech" in t.lower() or "gadget" in t.lower() for t in tags_tech)


class TestEvaluationMetrics:
    """evaluation_metrics block must reflect actual feature values."""

    def test_metrics_reflect_brightness(self):
        metrics_a = build_evaluation_metrics(AD_A_BRIGHT_FACE)
        metrics_b = build_evaluation_metrics(AD_B_DARK_NOFACE)

        # Bright ad should be status=good, dark ad should be warn_low
        assert metrics_a["brightness_mean"]["status"] == "good", f"Expected good, got {metrics_a['brightness_mean']['status']}"
        assert metrics_b["brightness_mean"]["status"] == "warn_low", f"Expected warn_low, got {metrics_b['brightness_mean']['status']}"

    def test_metrics_contain_actual_value_strings(self):
        metrics = build_evaluation_metrics(AD_A_BRIGHT_FACE)
        # Brightness value 185 should appear in the value string
        assert "185" in metrics["brightness_mean"]["value"], (
            f"Expected 185 in brightness value, got: {metrics['brightness_mean']['value']}"
        )

    def test_video_metrics_not_na_for_video(self):
        metrics = build_evaluation_metrics(AD_C_HIGHMOTION_VIDEO)
        assert "N/A" not in metrics["hook_strength"]["value"], "Video should have hook_strength value"
        assert "N/A" not in metrics["motion_intensity"]["value"], "Video should have motion_intensity value"

    def test_image_video_metrics_are_na(self):
        metrics = build_evaluation_metrics(AD_A_BRIGHT_FACE)
        assert "N/A" in metrics["hook_strength"]["value"], "Image should show N/A for hook_strength"

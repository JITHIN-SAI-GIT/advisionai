"""
Dynamic Ad-Specific Hashtag Generator for AdVision AI.

Analyzes the actual uploaded advertisement (image/video) and its extracted
creative content (product/service, brand, category, visual elements, text,
target audience, marketing objective, and selected platform) to generate
unique, contextual, and balanced hashtag combinations.
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image

logger = logging.getLogger("advision.hashtags")

# In-memory LRU cache keyed by ad content hash + platforms + caption
_CACHE: Dict[str, List[str]] = {}
_MAX_CACHE_SIZE = 128


def _get_api_key() -> str:
    """Retrieve GEMINI_API_KEY from environment or nearby .env files."""
    api_key = os.environ.get("GEMINI_API_KEY", "")
    if api_key:
        return api_key

    # Check ml-service/.env, backend/.env, and root .env
    current_dir = Path(__file__).resolve().parent
    candidate_paths = [
        current_dir.parent.parent / ".env",  # ml-service/.env
        current_dir.parent.parent.parent / "backend" / ".env",  # backend/.env
        current_dir.parent.parent.parent / ".env",  # root/.env
    ]
    for p in candidate_paths:
        if p.exists():
            try:
                for line in p.read_text(encoding="utf-8").splitlines():
                    line = line.strip()
                    if line.startswith("GEMINI_API_KEY="):
                        val = line.split("=", 1)[1].strip().strip('"').strip("'")
                        if val:
                            os.environ["GEMINI_API_KEY"] = val
                            return val
            except Exception as e:
                logger.debug("Failed reading %s: %s", p, e)

    return ""


def _extract_representative_image(file_bytes: bytes, is_video: bool) -> Optional[Image.Image]:
    """Extract a representative PIL Image from image bytes or video keyframes."""
    if not file_bytes:
        return None

    if not is_video:
        try:
            pil_img = Image.open(io.BytesIO(file_bytes))
            if pil_img.mode != "RGB":
                pil_img = pil_img.convert("RGB")
            # Downscale if excessively large to ensure fast API processing
            max_dim = 1024
            if max(pil_img.size) > max_dim:
                pil_img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
            return pil_img
        except Exception as e:
            logger.warning("[hashtags] Failed to open image with PIL: %s", e)
            # Try OpenCV decode fallback
            try:
                arr = np.frombuffer(file_bytes, dtype=np.uint8)
                bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                if bgr is not None:
                    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                    return Image.fromarray(rgb)
            except Exception as e2:
                logger.warning("[hashtags] OpenCV fallback decode failed: %s", e2)
            return None

    # Video keyframe extraction
    import tempfile
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tmp:
            tmp.write(file_bytes)
            tmp_path = tmp.name

        cap = cv2.VideoCapture(tmp_path)
        if not cap.isOpened():
            return None

        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        if total_frames <= 0:
            cap.release()
            return None

        # Sample up to 5 candidate frames across the video and choose the one
        # with highest visual contrast/entropy (most informative ad frame)
        sample_indices = [
            0,
            min(int(fps * 1), max(0, total_frames - 1)),
            min(int(fps * 2), max(0, total_frames - 1)),
            total_frames // 4,
            total_frames // 2,
        ]

        best_frame = None
        best_score = -1.0

        for f_idx in sample_indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
            ret, frame = cap.read()
            if not ret or frame is None:
                continue

            h, w = frame.shape[:2]
            if max(h, w) > 360:
                scale = 360 / float(max(h, w))
                frame = cv2.resize(frame, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)

            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            score = float(gray.std())  # Variance/contrast as quality metric
            if score > best_score:
                best_score = score
                best_frame = frame

        cap.release()

        if best_frame is not None:
            rgb = cv2.cvtColor(best_frame, cv2.COLOR_BGR2RGB)
            pil_img = Image.fromarray(rgb)
            if max(pil_img.size) > 1024:
                pil_img.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
            return pil_img

    except Exception as e:
        logger.warning("[hashtags] Failed to extract video keyframe: %s", e)
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass

    return None


def _clean_hashtag(tag: str) -> str:
    """Normalize a hashtag string: ensure '#' prefix, strip punctuation/spaces."""
    tag = tag.strip()
    if not tag:
        return ""
    if not tag.startswith("#"):
        tag = "#" + tag
    # Remove any characters not alphanumeric or underscore
    cleaned = "#" + re.sub(r"[^\w]", "", tag[1:])
    return cleaned if len(cleaned) > 2 else ""


def _generate_with_gemini(
    image: Image.Image,
    filename: str,
    caption: str,
    platforms: List[str],
    features: Dict[str, Any],
    api_key: str,
) -> Optional[List[str]]:
    """Use Gemini Multimodal Vision to analyze the ad and generate targeted hashtags."""
    try:
        import google.generativeai as genai

        genai.configure(api_key=api_key)
        # Use gemini-3.5-flash-lite as verified in project configuration
        model = genai.GenerativeModel("gemini-3.5-flash-lite")

        platform_str = ", ".join(platforms) if platforms else "Instagram"
        face_count = features.get("face_count", 0)
        has_face_desc = f"People/Faces detected: {face_count}" if face_count > 0 else "No human faces detected (product/graphic focus)"

        prompt = f"""You are an elite social media advertising and growth marketing strategist for AdVision AI.
Analyze this uploaded advertisement creative thoroughly and generate relevant, unique, and contextual hashtags tailored specifically to this ad.

Creative Context:
- Target Platform(s): {platform_str}
- Filename: {filename or "ad_creative"}
- Caption/Copy provided: "{caption or "None"}"
- Visual cues: {has_face_desc}

Your task:
1. Identify:
   - Specific product or service being advertised.
   - Brand or business type (if identifiable, or industry type).
   - Ad category or niche (e.g. streetwear, specialty coffee, SaaS, fitness, home decor, luxury travel).
   - Visual elements, key objects, and colors.
   - Any text or offer visible inside the ad.
   - Intended target audience.
   - Marketing objective (e.g. product launch, flash sale, brand awareness, lead generation).
2. Follow social media platform conventions:
   - Instagram: Niche community tags, aesthetic/content tags, high-intent discovery tags.
   - TikTok: Short, punchy, conversational, community-specific tags.
   - YouTube: Searchable keywords, video niche tags, topic identifiers.
   - Facebook: Interest-based, community, product category tags.
3. Generate a balanced combination of 8 to 12 hashtags:
   - 2-3 Product-specific hashtags (naming the exact product/service)
   - 2-3 Niche/Category hashtags (the specific industry/niche)
   - 2-3 Audience-relevant hashtags (who would buy or engage with this)
   - 1-2 Campaign or marketing objective hashtags (e.g. #NewArrivals, #SpecialOffer)
   - 1-2 Contextual discoverability hashtags

CRITICAL RULES:
- DO NOT return generic, repetitive hashtags like #DigitalMarketing, #SocialMediaAds, #GrowthMarketing, #BoldVisuals, or #AdPerformance unless the ad is literally promoting a marketing agency.
- The hashtags MUST be directly relevant to the actual product, scene, and message of this specific ad.
- Return ONLY a valid JSON object with the following schema:
{{
  "product_or_service": "string",
  "category_or_niche": "string",
  "target_audience": "string",
  "hashtags": ["#tag1", "#tag2", "#tag3", "#tag4", "#tag5", "#tag6", "#tag7", "#tag8", "#tag9", "#tag10"]
}}
No markdown formatting outside the JSON, no commentary.
"""

        response = model.generate_content([prompt, image])
        text = response.text.strip()
        # Clean any markdown code blocks
        clean_json = re.sub(r"^```(?:json)?\s*", "", text, flags=re.MULTILINE)
        clean_json = re.sub(r"\s*```$", "", clean_json, flags=re.MULTILINE).strip()

        data = json.loads(clean_json)
        raw_tags = data.get("hashtags", [])
        if isinstance(raw_tags, list) and len(raw_tags) >= 5:
            cleaned = []
            seen = set()
            for t in raw_tags:
                tag = _clean_hashtag(str(t))
                if tag and tag.lower() not in seen:
                    seen.add(tag.lower())
                    cleaned.append(tag)
            if len(cleaned) >= 5:
                logger.info(
                    "[hashtags] Gemini generated %d hashtags for '%s' (category: %s)",
                    len(cleaned),
                    filename,
                    data.get("category_or_niche", "unknown"),
                )
                return cleaned[:12]

    except Exception as e:
        logger.warning("[hashtags] Gemini generation failed: %s", e)

    return None


def _generate_contextual_fallback(
    filename: str,
    caption: str,
    platforms: List[str],
    features: Dict[str, Any],
    is_video: bool,
) -> List[str]:
    """
    Robust fallback when Gemini is unavailable or rate-limited.
    Generates contextual, diverse hashtags from filename semantic cues,
    caption text analysis, and OpenCV visual metrics.
    """
    tags: List[str] = []
    seen = set()

    def add_tag(t: str):
        cleaned = _clean_hashtag(t)
        if cleaned and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            tags.append(cleaned)

    # 1. Semantic extraction from filename & caption
    raw_text = f"{filename} {caption}".lower()
    # Remove file extensions
    raw_text = re.sub(r"\.(mp4|mov|jpg|jpeg|png|webp|gif)", " ", raw_text)
    # Split camelCase and delimiters
    tokens = re.findall(r"[a-z]{3,}", re.sub(r"([a-z])([A-Z])", r"\1 \2", raw_text))

    stop_words = {
        "the", "and", "for", "with", "from", "this", "that", "your", "our",
        "video", "image", "file", "download", "final", "edit", "copy", "test",
        "ad", "advertisement", "version", "untitled", "screen", "shot", "recording",
    }
    keywords = [w for w in tokens if w not in stop_words]

    # Category heuristic mappings from keywords
    domain_mappings = {
        ("shoe", "sneaker", "footwear", "kicks"): ["#SneakerHead", "#KicksOfTheDay", "#FootwearFashion", "#SneakerDrop"],
        ("cloth", "apparel", "fashion", "style", "wear", "dress", "outfit", "shirt"): ["#OOTD", "#FashionInspo", "#StreetwearStyle", "#StyleDaily"],
        ("food", "burger", "pizza", "restaurant", "cafe", "coffee", "bake", "eats", "recipe", "delicious", "meal"): ["#FoodieLovers", "#DeliciousEats", "#CulinaryArt", "#TasteThis"],
        ("gym", "fit", "workout", "fitness", "muscle", "train", "health", "diet", "protein"): ["#FitnessGoals", "#WorkoutMotivation", "#GymLife", "#FitFam"],
        ("tech", "app", "phone", "gadget", "software", "ai", "laptop", "code", "dev", "saas"): ["#TechGadgets", "#FutureTech", "#DigitalInnovation", "#TechTrends"],
        ("beauty", "skin", "cosmetic", "glow", "makeup", "hair", "serum", "care"): ["#SkincareRoutine", "#BeautyGlow", "#CosmeticsLovers", "#CleanBeauty"],
        ("car", "auto", "vehicle", "drive", "ride", "motor", "speed"): ["#CarEnthusiast", "#AutoTrends", "#DriveLifestyle", "#CarCulture"],
        ("travel", "trip", "hotel", "tour", "explore", "vacation", "resort", "destination"): ["#WanderlustTravel", "#TravelDestinations", "#ExploreMore", "#TravelGoals"],
        ("home", "decor", "interior", "living", "furniture", "design", "cozy"): ["#HomeDecorInspo", "#InteriorStyling", "#CozyLiving", "#DesignDetails"],
        ("pet", "dog", "cat", "puppy", "kitten", "animal"): ["#PetLoversClub", "#FurBabyLove", "#PetCareTips", "#CutePetsDaily"],
    }

    matched_category = False
    for triggers, category_tags in domain_mappings.items():
        if any(tr in raw_text for tr in triggers):
            matched_category = True
            for ct in category_tags:
                add_tag(ct)
            break

    # If specific keywords found in filename or caption, turn top keywords into hashtags
    for kw in keywords[:4]:
        capitalized = kw.capitalize()
        add_tag(f"#{capitalized}")
        add_tag(f"#{capitalized}Life")

    # 2. Visual elements from OpenCV features
    brightness = features.get("brightness_mean", 128.0)
    contrast = features.get("color_contrast_score", 30.0)
    face_count = features.get("face_count", 0)
    face_pct = features.get("face_screen_pct", 0.0)

    if face_count > 0 or face_pct > 10.0:
        add_tag("#PeopleAndLifestyle")
        add_tag("#RealStories")
    else:
        add_tag("#ProductShowcase")
        add_tag("#VisualCraft")

    if contrast > 50.0:
        add_tag("#StrikingVisuals")
    elif brightness < 70.0:
        add_tag("#MoodyAesthetic")

    # 3. Objective & CTA signals
    cta_type = features.get("cta_type", "none")
    if cta_type == "buy":
        add_tag("#ShopTheCollection")
        add_tag("#ExclusiveDeal")
    elif cta_type == "learn":
        add_tag("#DiscoverNow")
        add_tag("#LevelUp")
    elif cta_type == "urgency":
        add_tag("#LimitedTimeOffer")
        add_tag("#DontWait")
    else:
        add_tag("#WhatsNew")

    # 4. Platform-specific strategy
    platform_primary = platforms[0] if platforms else "instagram"
    if "tiktok" in platforms:
        add_tag("#TikTokFinds")
        add_tag("#MustWatch")
    elif "youtube" in platforms:
        add_tag("#Shorts")
        add_tag("#VideoShowcase")
    elif "facebook" in platforms:
        add_tag("#CommunityFirst")
        add_tag("#BrandSpotlight")
    else:
        add_tag("#ExploreDaily")
        add_tag("#CreativeInspo")

    if is_video:
        motion = features.get("motion_intensity", 0)
        if motion > 40:
            add_tag("#DynamicReel")
        else:
            add_tag("#CinematicAd")

    # If still fewer than 8 tags, add creative discovery tags
    fallback_fillers = [
        "#TrendSpotting", "#CreatorSpotlight", "#NewRelease", "#InspireEveryday",
        "#QualityFirst", "#CuratedCollection"
    ]
    for filler in fallback_fillers:
        if len(tags) >= 10:
            break
        add_tag(filler)

    return tags[:10]


def generate_dynamic_hashtags(
    file_bytes: Optional[bytes] = None,
    is_video: bool = False,
    filename: str = "",
    caption: str = "",
    platforms: Optional[List[str]] = None,
    features: Optional[Dict[str, Any]] = None,
) -> List[str]:
    """
    Main entry point for dynamic, advertisement-specific hashtag generation.

    Analyzes uploaded creative content via Gemini Vision when available,
    falling back to OpenCV visual cues + semantic keyword extraction.
    Guarantees contextual relevance, balanced combinations, platform specificity,
    and cache safety.
    """
    platforms = [p.strip().lower() for p in (platforms or ["instagram"])]
    features = features or {}

    # Check cache keyed uniquely to this exact ad's content hash
    content_hash = ""
    if file_bytes:
        content_hash = hashlib.sha256(file_bytes[:32768]).hexdigest()
    else:
        # Fallback key from features + filename
        feat_str = f"{filename}_{features.get('brightness_mean', 0)}_{features.get('face_count', 0)}"
        content_hash = hashlib.sha256(feat_str.encode()).hexdigest()

    cache_key = f"{content_hash}_{'_'.join(sorted(platforms))}_{caption}"
    if cache_key in _CACHE:
        logger.debug("[hashtags] Cache hit for key %s", cache_key[:16])
        return list(_CACHE[cache_key])

    generated_tags: Optional[List[str]] = None

    # Step 1: Attempt Gemini Multimodal Vision analysis
    api_key = _get_api_key()
    if api_key and file_bytes:
        try:
            image = _extract_representative_image(file_bytes, is_video)
            if image is not None:
                generated_tags = _generate_with_gemini(
                    image=image,
                    filename=filename,
                    caption=caption,
                    platforms=platforms,
                    features=features,
                    api_key=api_key,
                )
        except Exception as e:
            logger.warning("[hashtags] Gemini Vision workflow failed: %s", e)

    # Step 2: Contextual fallback if Gemini was unavailable or yielded insufficient tags
    if not generated_tags or len(generated_tags) < 5:
        logger.info("[hashtags] Using contextual feature/semantic fallback for '%s'", filename)
        generated_tags = _generate_contextual_fallback(
            filename=filename,
            caption=caption,
            platforms=platforms,
            features=features,
            is_video=is_video,
        )

    # Step 3: Populate cache (bounded size)
    if len(_CACHE) >= _MAX_CACHE_SIZE:
        _CACHE.pop(next(iter(_CACHE)))
    _CACHE[cache_key] = list(generated_tags)

    return generated_tags


"""
Vision feature extraction — uses PIL + OpenCV (no torch/CLIP required).

Extracts the following per-ad measurable attributes:
  - brightness_mean        : average pixel luminance (0-255)
  - brightness_std         : std-dev of luminance (high = high contrast)
  - saturation_mean        : HSV saturation mean (0-255)
  - color_contrast_score   : estimated contrast via std of LAB L-channel (0-100)
  - face_count             : number of faces detected by Haar cascade
  - face_screen_pct        : % of frame area occupied by face bounding boxes
  - text_coverage_pct      : % of pixels that are likely text (dark on light or
                             light on dark, detected via adaptive thresholding)
  - scene_change_rate      : scene cuts per second (video only)
  - avg_shot_length_sec    : seconds between scene cuts (video only)
  - motion_intensity       : frame-to-frame pixel diff, normalised 0-100 (video)
  - duration_seconds       : total video duration (video only)
  - hook_strength          : composite score from first 3 sec of video (0-1)
  - is_video               : bool flag

For images: scene_change_rate, avg_shot_length_sec, motion_intensity,
            duration_seconds, hook_strength are set to -1 (unknown).
"""

import io
import logging
from typing import Any

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# Load face detector once at module import time (no external download needed –
# the XML file ships with opencv-python-headless).
try:
    _face_cascade = cv2.CascadeClassifier(
        cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    )
    _FACE_DETECTOR_AVAILABLE = not _face_cascade.empty()
except Exception:
    _FACE_DETECTOR_AVAILABLE = False
    _face_cascade = None


def _analyse_frame(gray: np.ndarray, bgr: np.ndarray) -> dict[str, float]:
    """Compute per-frame metrics from a single BGR + greyscale frame pair."""
    # Brightness
    brightness_mean = float(gray.mean())
    brightness_std = float(gray.std())

    # Saturation
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    saturation_mean = float(hsv[:, :, 1].mean())

    # Color contrast via LAB L-channel std
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    color_contrast_score = float(lab[:, :, 0].std())

    # Text coverage via adaptive threshold (text = high-freq edges on uniform bg)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    thresh = cv2.adaptiveThreshold(
        blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 11, 2
    )
    text_coverage_pct = float(thresh.sum() / 255) / thresh.size * 100

    # Face detection
    face_count = 0
    face_screen_pct = 0.0
    if _FACE_DETECTOR_AVAILABLE:
        faces = _face_cascade.detectMultiScale(
            gray, scaleFactor=1.1, minNeighbors=4, minSize=(30, 30)
        )
        if len(faces) > 0:
            face_count = len(faces)
            total_pixels = bgr.shape[0] * bgr.shape[1]
            face_pixels = sum(w * h for (_, _, w, h) in faces)
            face_screen_pct = face_pixels / total_pixels * 100

    return {
        "brightness_mean": brightness_mean,
        "brightness_std": brightness_std,
        "saturation_mean": saturation_mean,
        "color_contrast_score": min(color_contrast_score, 100.0),
        "text_coverage_pct": text_coverage_pct,
        "face_count": float(face_count),
        "face_screen_pct": face_screen_pct,
    }


def extract_vision_features(file_bytes: bytes, is_video: bool) -> dict[str, Any]:
    """
    Main entry point. Raises on failure — no silent fallbacks.
    Returns a dict of float features plus log-friendly diagnostics.
    """
    if is_video:
        return _extract_video_features(file_bytes)
    else:
        return _extract_image_features(file_bytes)


def _extract_image_features(file_bytes: bytes) -> dict[str, Any]:
    arr = np.frombuffer(file_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError("Could not decode image — unsupported format or corrupted file.")

    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    metrics = _analyse_frame(gray, bgr)

    # Pacing score for images: treat as a static ad (score by composition quality)
    pacing_score = _pacing_score_image(metrics)

    return {
        **metrics,
        "scene_change_rate": -1.0,
        "avg_shot_length_sec": -1.0,
        "motion_intensity": -1.0,
        "duration_seconds": -1.0,
        "hook_strength": -1.0,
        "pacing_score": pacing_score,
        "is_video": False,
        "_diag": {
            "source": "image",
            "resolution": f"{bgr.shape[1]}x{bgr.shape[0]}",
            "file_bytes": len(file_bytes),
        },
    }


def _resize_frame(frame: np.ndarray, max_dim: int = 480) -> np.ndarray:
    """Downscale large frames (e.g. 4K) to fit within max_dim to save RAM/CPU."""
    h, w = frame.shape[:2]
    if max(h, w) <= max_dim:
        return frame
    scale = max_dim / float(max(h, w))
    new_w = max(1, int(w * scale))
    new_h = max(1, int(h * scale))
    return cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_AREA)


def _extract_video_features(file_bytes: bytes) -> dict[str, Any]:
    import tempfile, os

    # Write to temp file because cv2.VideoCapture needs a path
    suffix = ".mp4"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(file_bytes)
        tmp_path = tmp.name

    try:
        cap = cv2.VideoCapture(tmp_path)
        if not cap.isOpened():
            raise ValueError("cv2.VideoCapture could not open the video file.")

        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        duration_seconds = total_frames / fps if total_frames > 0 else 0.0

        # Sample at most 12 representative frames evenly across the video
        # (ensuring at least 1 frame per second for short videos, capped for Render Free RAM/CPU)
        MAX_SAMPLED_FRAMES = 12
        frame_metrics: list[dict] = []
        prev_gray = None
        frame_diffs: list[float] = []
        scene_changes = 0
        SCENE_CHANGE_THRESHOLD = 30.0  # mean absolute diff threshold
        hook_frames: list[dict] = []  # first 3 seconds

        if total_frames > 0:
            num_samples = min(MAX_SAMPLED_FRAMES, max(1, int(duration_seconds) + 1), total_frames)
            if num_samples == 1:
                sample_indices = [0]
            else:
                sample_indices = sorted(
                    {int(i * (total_frames - 1) / (num_samples - 1)) for i in range(num_samples)}
                )

            for f_idx in sample_indices:
                cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
                ret, frame = cap.read()
                if not ret or frame is None:
                    continue

                frame = _resize_frame(frame, max_dim=480)
                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

                if prev_gray is not None and gray.shape == prev_gray.shape:
                    diff = float(cv2.absdiff(gray, prev_gray).mean())
                    frame_diffs.append(diff)
                    if diff > SCENE_CHANGE_THRESHOLD:
                        scene_changes += 1

                m = _analyse_frame(gray, frame)
                frame_metrics.append(m)
                if f_idx < int(fps * 3):
                    hook_frames.append(m)

                prev_gray = gray
        else:
            # Fallback if container metadata lacks frame count
            sample_interval = max(1, int(fps))
            frame_idx = 0
            while len(frame_metrics) < MAX_SAMPLED_FRAMES:
                ret, frame = cap.read()
                if not ret or frame is None:
                    break
                if frame_idx % sample_interval == 0:
                    frame = _resize_frame(frame, max_dim=480)
                    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                    if prev_gray is not None and gray.shape == prev_gray.shape:
                        diff = float(cv2.absdiff(gray, prev_gray).mean())
                        frame_diffs.append(diff)
                        if diff > SCENE_CHANGE_THRESHOLD:
                            scene_changes += 1
                    m = _analyse_frame(gray, frame)
                    frame_metrics.append(m)
                    if frame_idx < int(fps * 3):
                        hook_frames.append(m)
                    prev_gray = gray
                frame_idx += 1
            duration_seconds = frame_idx / fps

        cap.release()

        if not frame_metrics:
            raise ValueError("Video has no readable frames.")

        # Aggregate frame metrics
        def avg(key: str) -> float:
            vals = [m[key] for m in frame_metrics]
            return float(np.mean(vals))

        aggregated = {
            "brightness_mean": avg("brightness_mean"),
            "brightness_std": avg("brightness_std"),
            "saturation_mean": avg("saturation_mean"),
            "color_contrast_score": avg("color_contrast_score"),
            "text_coverage_pct": avg("text_coverage_pct"),
            "face_count": avg("face_count"),
            "face_screen_pct": avg("face_screen_pct"),
        }

        # Motion intensity: 0-100 normalised
        motion_intensity = min(float(np.mean(frame_diffs)) * 2.0, 100.0) if frame_diffs else 0.0

        # Scene change rate (cuts/sec) and avg shot length
        scene_change_rate = scene_changes / duration_seconds if duration_seconds > 0 else 0.0
        avg_shot_length_sec = duration_seconds / (scene_changes + 1)

        # Hook strength: composite from first-3-sec brightness, face presence, motion
        hook_strength = _hook_strength(hook_frames, motion_intensity)

        # Pacing score
        pacing_score = _pacing_score_video(scene_change_rate, avg_shot_length_sec, motion_intensity)

        return {
            **aggregated,
            "scene_change_rate": round(scene_change_rate, 3),
            "avg_shot_length_sec": round(avg_shot_length_sec, 2),
            "motion_intensity": round(motion_intensity, 2),
            "duration_seconds": round(duration_seconds, 2),
            "hook_strength": round(hook_strength, 3),
            "pacing_score": round(pacing_score, 3),
            "is_video": True,
            "_diag": {
                "source": "video",
                "total_frames": total_frames,
                "fps": round(fps, 1),
                "sampled_frames": len(frame_metrics),
                "scene_changes": scene_changes,
                "file_bytes": len(file_bytes),
            },
        }
    finally:
        os.unlink(tmp_path)


def _hook_strength(hook_frames: list[dict], motion_intensity: float) -> float:
    """
    Estimate first-3-second hook strength:
      - High face presence in first 3 sec → good
      - High contrast / brightness → visually grabbing
      - Motion in first 3 sec → dynamic opening
    Returns 0.0–1.0
    """
    if not hook_frames:
        return 0.5

    face_score = min(np.mean([f["face_screen_pct"] for f in hook_frames]) / 20.0, 1.0)
    contrast_score = min(np.mean([f["color_contrast_score"] for f in hook_frames]) / 60.0, 1.0)
    motion_score = min(motion_intensity / 60.0, 1.0)
    brightness_score = 1.0 - abs(np.mean([f["brightness_mean"] for f in hook_frames]) - 128) / 128.0

    return float(np.mean([face_score, contrast_score, motion_score, brightness_score]))


def _pacing_score_video(scene_change_rate: float, avg_shot_sec: float, motion_intensity: float) -> float:
    """
    Pacing score for video (0-1).
    Good ad pacing: 0.3–1.0 cuts/sec, shot length 1-4 sec, moderate motion.
    """
    cut_score = 1.0 - min(abs(scene_change_rate - 0.6) / 1.0, 1.0)
    shot_score = 1.0 - min(abs(avg_shot_sec - 2.5) / 5.0, 1.0)
    motion_score = min(motion_intensity / 50.0, 1.0)
    return float(np.mean([cut_score, shot_score, motion_score]))


def _pacing_score_image(metrics: dict) -> float:
    """Pacing for a static image is driven by visual density (contrast + composition)."""
    contrast_score = min(metrics["color_contrast_score"] / 60.0, 1.0)
    text_score = 1.0 - min(metrics["text_coverage_pct"] / 30.0, 1.0)  # too much text is bad
    return float(np.mean([contrast_score, text_score]))

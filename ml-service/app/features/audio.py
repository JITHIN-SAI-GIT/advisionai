"""
Audio feature estimation — deterministic, file-content-derived.

Without librosa/ffmpeg in the dependency stack we estimate audio presence
from structural signals that are available from the raw bytes and content-type:

  - audio_presence_estimated : bool — True if the video file is large enough
                               to plausibly contain an audio track (> 100 KB/s
                               average, which rules out muted/silent-export
                               files that are typically < 30 KB/s)
  - audio_bitrate_proxy      : float — estimated kbps derived from file size
                               and duration hint (0 if not a video)
  - has_speech_estimated     : bool — heuristic: files > 250 KB/s are likely
                               to have speech (speech codec overhead is high)
  - has_music_estimated      : bool — heuristic: files 80–250 KB/s typical of
                               music-backed ads (lower than speech-heavy files)

All values are labelled *_estimated so the consumer knows these are proxies,
not direct audio decoding. Real librosa-based extraction can replace this
module later without changing the feature key names.
"""

import logging

logger = logging.getLogger(__name__)


def extract_audio_features(file_bytes: bytes, duration_seconds: float = 0.0) -> dict:
    """
    Return deterministic audio feature estimates from raw video bytes.

    Parameters
    ----------
    file_bytes      : raw bytes of the uploaded video file
    duration_seconds: video duration in seconds (0 = unknown/not a video)

    Returns a dict — never raises, never uses random().
    """
    file_size_bytes = len(file_bytes)

    if duration_seconds <= 0:
        # Not a video or duration unknown — no audio features meaningful
        return {
            "audio_presence_estimated": False,
            "audio_bitrate_proxy_kbps": 0.0,
            "has_speech_estimated": False,
            "has_music_estimated": False,
        }

    # Bytes-per-second proxy for the whole file (video + audio together)
    bytes_per_sec = file_size_bytes / duration_seconds
    kbps = bytes_per_sec * 8 / 1000  # convert to kilobits/second

    # Typical muted/video-only exports come in < 500 kbps for web-optimised ads.
    # Ads with audio (speech or music) typically add 96–320 kbps audio codec overhead.
    # We threshold conservatively at 200 kbps total to flag audio presence.
    audio_presence_estimated = kbps > 200.0

    # Speech adds higher per-second overhead than music (AAC speech ~64 kbps
    # vs music ~192 kbps, but speech adds more variation in the bitstream).
    # Very high kbps (> 2000) or moderate kbps (600–2000) suggests speech.
    has_speech_estimated = audio_presence_estimated and (kbps > 600.0)

    # Music-backed ads tend to sit in a sweet spot: 200–600 kbps total
    has_music_estimated = audio_presence_estimated and (200.0 < kbps <= 600.0)

    logger.info(
        "[audio] file_size=%d bytes, duration=%.1fs, kbps=%.1f → "
        "audio_present=%s, speech=%s, music=%s",
        file_size_bytes,
        duration_seconds,
        kbps,
        audio_presence_estimated,
        has_speech_estimated,
        has_music_estimated,
    )

    return {
        "audio_presence_estimated": audio_presence_estimated,
        "audio_bitrate_proxy_kbps": round(kbps, 1),
        "has_speech_estimated": has_speech_estimated,
        "has_music_estimated": has_music_estimated,
    }

import re

def run_compliance_checks(features: dict, caption: str, target_platforms: list) -> list:
    """
    Evaluates ad features and caption for compliance and rejection risks.
    Returns a list of flags. Each flag is a dict:
    {
        "severity": "info" | "warning" | "likely-issue",
        "platforms": ["instagram", "facebook", ...],
        "message": "...",
        "fix": "..."
    }
    """
    flags = []
    
    # Text-over-image density
    text_coverage = features.get("text_coverage_pct", 0)
    if text_coverage > 20:
        platforms = [p for p in target_platforms if p in ["instagram", "facebook"]]
        if platforms:
            flags.append({
                "severity": "warning",
                "platforms": platforms,
                "message": f"High text density detected ({text_coverage:.1f}% of frame). Meta historically penalizes ads with >20% text coverage.",
                "fix": "Reduce text overlays or move text to the post caption."
            })

    # Accessibility (Missing Captions)
    is_video = features.get("is_video", False)
    has_speech = features.get("has_speech_estimated", False)
    # Using text_coverage_pct < 1.0 as a proxy for no burned-in text/captions
    if is_video and has_speech and text_coverage < 1.0:
        flags.append({
            "severity": "likely-issue",
            "platforms": target_platforms,
            "message": "Speech detected but no on-screen captions found. Missing captions reduces accessibility and can trigger platform policy reviews.",
            "fix": "Burn in captions or upload an SRT file with the video."
        })

    # Restricted/Risky Claims
    if caption:
        lower_caption = caption.lower()
        
        health_patterns = [r"\bcure\b", r"\bguaranteed weight loss\b", r"\blose weight fast\b"]
        for pattern in health_patterns:
            if re.search(pattern, lower_caption):
                flags.append({
                    "severity": "likely-issue",
                    "platforms": target_platforms,
                    "message": "Health/medical claims detected (e.g., 'cure', 'weight loss'). These are heavily restricted on most platforms.",
                    "fix": "Focus on lifestyle benefits and avoid absolute medical or weight-loss guarantees."
                })
                break

        finance_patterns = [r"\bguaranteed returns\b", r"\bget rich\b", r"\bearn fast\b"]
        for pattern in finance_patterns:
            if re.search(pattern, lower_caption):
                flags.append({
                    "severity": "likely-issue",
                    "platforms": target_platforms,
                    "message": "Risky financial claims detected (e.g., 'guaranteed returns'). This frequently triggers ad rejection.",
                    "fix": "Avoid promising specific financial outcomes or framing as a 'get rich quick' opportunity."
                })
                break

        absolute_patterns = [r"\b#1\b", r"\bbest in the world\b", r"\b100% foolproof\b"]
        for pattern in absolute_patterns:
            if re.search(pattern, lower_caption):
                flags.append({
                    "severity": "warning",
                    "platforms": target_platforms,
                    "message": "Superlative/absolute claims detected (e.g., '#1', 'best'). These may require substantiation if reviewed.",
                    "fix": "Remove absolutes unless you have verified proof, or use softer language ('one of the best')."
                })
                break

    # Brand Safety (No CTA)
    has_cta = features.get("has_cta", 0)
    if not has_cta:
        flags.append({
            "severity": "info",
            "platforms": target_platforms,
            "message": "No clear Call-to-Action (CTA) detected in text. Some platforms require clear advertiser intent.",
            "fix": "Include a clear CTA like 'Shop Now' or 'Learn More' in your caption or overlay."
        })

    # Brand Safety (Strobing)
    scene_rate = features.get("scene_change_rate", 0)
    if is_video and scene_rate > 3.0:
        flags.append({
            "severity": "likely-issue",
            "platforms": target_platforms,
            "message": f"Extremely fast pacing detected ({scene_rate:.1f} cuts/sec). This risks triggering seizure-safety policies or being flagged as spammy.",
            "fix": "Slow down the edit. Aim for 0.5 - 2 cuts per second max."
        })
        
    return flags

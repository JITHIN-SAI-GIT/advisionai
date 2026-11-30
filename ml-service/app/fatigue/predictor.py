from typing import Dict, Any, List

def predict_fatigue(features: Dict[str, Any]) -> Dict[str, Any]:
    """
    Heuristic model for predicting ad fatigue (performance decay over time).
    Since we don't have historical labeled fatigue data, this uses industry-standard 
    heuristics based on creative patterns.
    """
    
    # Base decay factors
    # A standard ad might retain 95% at day 3, 85% at day 7, 70% at day 14, 50% at day 30
    base_retention = {
        "day3": 0.95,
        "day7": 0.85,
        "day14": 0.70,
        "day30": 0.50
    }
    
    # 1. Novelty / Attention signals (Fast pacing, high emotion, strong hook)
    # Heuristic: Highly novel/fast-paced ads capture attention initially but burn out faster
    # as the audience habituates to the novelty.
    visual = features.get('visual', {})
    audio = features.get('audio', {})
    text = features.get('text', {})
    
    pacing = visual.get('pacing_score', 0.5) # 0 to 1
    emotion = audio.get('emotion_intensity', 0.5) # 0 to 1
    
    novelty_burn_penalty = 0
    if pacing > 0.8:
        novelty_burn_penalty += 0.05
    if emotion > 0.8:
        novelty_burn_penalty += 0.05
        
    # 2. Message Complexity / Simplicity
    # Heuristic: Simple, clear messages are evergreen and fatigue slower. Complex messages
    # require higher cognitive load and may be scrolled past more quickly on repeated viewings.
    complexity = text.get('complexity_score', 0.5)
    complexity_penalty = 0
    if complexity > 0.7:
        complexity_penalty += 0.05
    elif complexity < 0.4:
        complexity_penalty -= 0.05 # Bonus for simplicity
        
    # 3. Trend Dependency
    # Heuristic: Trend-driven content fatigues rapidly as the trend dies or becomes saturated.
    # Placeholder: currently mapping from hashtag density or music type if available
    is_trend_driven = text.get('trend_score', 0.0) > 0.6
    trend_penalty = 0.10 if is_trend_driven else 0.0
    
    # 4. Visual Variety within the ad
    # Heuristic: Ads with more distinct scenes or visual elements can withstand more impressions
    # before feeling repetitive.
    scene_changes = visual.get('scene_changes', 5)
    variety_bonus = 0
    if scene_changes > 10:
        variety_bonus = 0.08
    elif scene_changes < 3:
        variety_bonus = -0.05
        
    # Calculate final retention multipliers
    # We apply the penalties more heavily to later days
    
    def apply_modifiers(base: float, day_weight: float) -> float:
        total_mod = (novelty_burn_penalty + complexity_penalty + trend_penalty - variety_bonus) * day_weight
        # Clamp between 0.1 and 1.0
        return max(0.1, min(1.0, base - total_mod))
        
    curve = {
        "day3": round(apply_modifiers(base_retention["day3"], 0.2) * 100),
        "day7": round(apply_modifiers(base_retention["day7"], 0.5) * 100),
        "day14": round(apply_modifiers(base_retention["day14"], 1.0) * 100),
        "day30": round(apply_modifiers(base_retention["day30"], 1.5) * 100)
    }
    
    # Determine recommended refresh day (when performance drops below 70%)
    refresh_day = 30
    if curve["day3"] < 70:
        refresh_day = 3
    elif curve["day7"] < 70:
        refresh_day = 7
    elif curve["day14"] < 70:
        refresh_day = 14
    elif curve["day30"] < 70:
        refresh_day = 30
    else:
        refresh_day = 45 # Arbitrary beyond 30 days
        
    return {
        "curve": curve,
        "refresh_by_day": refresh_day,
        "confidence": "Low (Estimated)",
        "basis": "Estimated from creative pattern heuristics (pacing, complexity, variety). Improves as real campaign data is reported."
    }

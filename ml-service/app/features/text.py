"""
Text feature extraction from ad caption/copy.

Extracts purely rule-based / regex features (no sentence-transformers required):
  - word_count
  - char_count
  - avg_word_length
  - sentence_count
  - has_cta           : contains a direct call-to-action phrase
  - cta_type          : which CTA category ("buy", "learn", "engage", "urgency", "none")
  - hashtag_count
  - emoji_count
  - caps_ratio        : ratio of uppercase letters (shouting detection)
  - question_count    : number of "?" (engagement hook)
  - exclamation_count : number of "!"
  - sentiment_polarity: rule-based positive/negative word count (-1 to +1)
  - readability_score : Flesch-like score based on avg word/sentence length (0-1)
"""

import re
import unicodedata
from typing import Optional

# Simple positive/negative lexicons (no external lib required)
_POSITIVE_WORDS = {
    "amazing", "love", "best", "great", "awesome", "free", "save",
    "easy", "fast", "exclusive", "new", "improve", "win", "top",
    "perfect", "beautiful", "incredible", "guaranteed", "premium",
    "powerful", "simple", "trusted", "proven", "popular",
}
_NEGATIVE_WORDS = {
    "fail", "bad", "poor", "worst", "difficult", "slow", "expensive",
    "complicated", "ugly", "broken", "wrong", "never", "hate", "boring",
    "waste", "cheap", "fake", "spam",
}

_CTA_PATTERNS = {
    "buy":     r"\b(buy|shop|purchase|order|get yours|add to cart)\b",
    "learn":   r"\b(learn more|find out|discover|explore|read more|see how)\b",
    "engage":  r"\b(like|comment|share|follow|tag a friend|subscribe|join)\b",
    "urgency": r"\b(limited|today only|hurry|last chance|don'?t miss|expires|now)\b",
}

def _count_emojis(text: str) -> int:
    return sum(
        1 for ch in text
        if unicodedata.category(ch) in ("So", "Cs") or "\U0001F600" <= ch <= "\U0001FAD6"
    )

def _sentiment(words: list[str]) -> float:
    pos = sum(1 for w in words if w in _POSITIVE_WORDS)
    neg = sum(1 for w in words if w in _NEGATIVE_WORDS)
    total = pos + neg
    if total == 0:
        return 0.0
    return (pos - neg) / total

def extract_text_features(text: Optional[str]) -> dict:
    """
    Returns a feature dict from ad caption/copy.
    If text is None or empty, returns neutral/zero values — never raises.
    """
    if not text or not text.strip():
        return {
            "word_count": 0,
            "char_count": 0,
            "avg_word_length": 0.0,
            "sentence_count": 0,
            "has_cta": 0,
            "cta_type": "none",
            "hashtag_count": 0,
            "emoji_count": 0,
            "caps_ratio": 0.0,
            "question_count": 0,
            "exclamation_count": 0,
            "sentiment_polarity": 0.0,
            "readability_score": 0.5,
        }

    words = text.split()
    lower = text.lower()
    alpha_chars = [c for c in text if c.isalpha()]

    word_count = len(words)
    char_count = len(text)
    avg_word_length = float(sum(len(w) for w in words) / max(word_count, 1))
    sentences = re.split(r"[.!?]+", text)
    sentence_count = max(len([s for s in sentences if s.strip()]), 1)

    # CTA detection
    cta_type = "none"
    has_cta = 0
    for ctype, pattern in _CTA_PATTERNS.items():
        if re.search(pattern, lower):
            has_cta = 1
            cta_type = ctype
            break

    hashtag_count = sum(1 for w in words if w.startswith("#"))
    emoji_count = _count_emojis(text)

    caps_ratio = (
        sum(1 for c in alpha_chars if c.isupper()) / len(alpha_chars)
        if alpha_chars else 0.0
    )

    question_count = text.count("?")
    exclamation_count = text.count("!")

    lower_words = [w.strip(".,!?#@") for w in lower.split()]
    sentiment_polarity = _sentiment(lower_words)

    # Flesch-inspired readability (higher = easier/better for ads)
    avg_words_per_sentence = word_count / sentence_count
    readability_score = max(0.0, min(1.0, 1.0 - (avg_word_length - 4) / 8.0 - (avg_words_per_sentence - 10) / 30.0))

    return {
        "word_count": word_count,
        "char_count": char_count,
        "avg_word_length": round(avg_word_length, 2),
        "sentence_count": sentence_count,
        "has_cta": has_cta,
        "cta_type": cta_type,
        "hashtag_count": hashtag_count,
        "emoji_count": emoji_count,
        "caps_ratio": round(caps_ratio, 3),
        "question_count": question_count,
        "exclamation_count": exclamation_count,
        "sentiment_polarity": round(sentiment_polarity, 3),
        "readability_score": round(readability_score, 3),
    }

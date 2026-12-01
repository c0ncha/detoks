"""Rules a viewer writes ("no weight loss"): words or phrases matched against a clip's text.

Text only: a rule can't see what's in the video or know that "slimming" means "weight loss" (docs/at-scale.md).
Matches whole words plus common endings, so "diet" finds "dieting" but "oo" doesn't find "food".
"""
from __future__ import annotations

import re

from .catalog import Catalog, Video

MAX_RULES = 30
MAX_WORDS = 60  # characters in one rule


def _pattern(words: str) -> re.Pattern | None:
    parts = re.findall(r"\w+", words.lower())
    return re.compile(r"\b" + r"\W+".join(map(re.escape, parts)) + r"(?:e?s|ed|ing|ers?)?\b") if parts else None


def searchable(v: Video) -> str:
    return " | ".join([v.caption, v.title_en, v.category, v.subtopic, *v.keywords]).lower()


def matching(words: str, catalog: Catalog) -> set[int]:
    """pids of playable clips a rule would hide."""
    pattern = _pattern(words)
    if pattern is None:
        return set()
    return {v.pid for v in catalog.videos if v.has_clip and pattern.search(searchable(v))}

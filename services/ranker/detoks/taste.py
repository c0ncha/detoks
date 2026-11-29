"""What a viewer has told (or taught) the algorithm. Kept per viewer, across sessions.

Two parts:
- **Explicit feedback**, shared by every ranker: "Show less of this" scales a topic down, "No videos
  like this" removes it.
- **Learned weights**, one set per ranker, each learned from that ranker's own objective:
  Baseline from watch time (what you watch), Detoks from likes, sends and comments (what you choose).
  Each ranker's `learn()` updates its set; feed.record() calls it for every watch event. Added to the
  viewer's long-run affinity in rankers/signals.session_preference.

- **History**, one per ranker: which clips each ranker has already shown this viewer, in any session,
  so a new feed shows new clips (Ranker.candidates). Per ranker so compare mode stays fair.

Stored in memory for now (TasteStore).
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

LESS_FACTOR = 0.4  # each "Show less of this" multiplies the topic's preference by this


@dataclass
class Taste:
    less: Counter[int] = field(default_factory=Counter)  # root_id -> times the viewer asked for less
    blocked: set[int] = field(default_factory=set)       # root_ids the viewer never wants to see
    learned: dict[str, Counter[int]] = field(default_factory=dict)  # ranker name -> root_id -> weight
    history: dict[str, dict[int, int]] = field(default_factory=dict)  # ranker name -> pid -> when last shown
    _clock: int = 0

    def learned_for(self, ranker: str) -> Counter[int]:
        return self.learned.setdefault(ranker, Counter())

    def history_for(self, ranker: str) -> dict[int, int]:
        """pid -> a counter that grows with each clip shown; smaller = shown longer ago."""
        return self.history.setdefault(ranker, {})

    def remember_shown(self, ranker: str, pids: list[int]) -> None:
        h = self.history_for(ranker)
        for pid in pids:
            self._clock += 1
            h[pid] = self._clock

    def clear(self) -> None:
        """Forget everything: feedback, learned weights and history (in place, so open sessions see it too)."""
        self.less.clear()
        self.blocked.clear()
        self.learned.clear()
        self.history.clear()

    def factor(self, root_id: int) -> float:
        return LESS_FACTOR ** self.less[root_id]

    def apply(self, kind: str, root_id: int) -> None:
        if kind == "less":
            self.less[root_id] += 1
        elif kind == "undo_less":
            self.less[root_id] = max(0, self.less[root_id] - 1)
        elif kind == "none":
            self.blocked.add(root_id)
        elif kind == "undo_none":
            self.blocked.discard(root_id)
        else:
            raise ValueError(f"unknown feedback {kind!r}")


FEEDBACK_NOTES = {  # short form for the live strip's "last change"
    "less": "Less {cat}",
    "undo_less": "Back to normal: {cat}",
    "none": "No more {cat}",
    "undo_none": "{cat} allowed again",
}

FEEDBACK_MESSAGES = {
    "less": "You'll see less {cat}. Undo anytime.",
    "undo_less": "Back to normal for {cat}.",
    "none": "You won't see {cat} videos. Undo anytime.",
    "undo_none": "{cat} videos can show up again.",
}


class TasteStore:
    """In-memory, keyed by user_id. Swap for Postgres with the same methods."""

    def __init__(self) -> None:
        self._tastes: dict[str, Taste] = {}

    def get(self, user_id: str) -> Taste:
        return self._tastes.setdefault(user_id, Taste())

    def reset(self, user_id: str) -> None:
        self.get(user_id).clear()

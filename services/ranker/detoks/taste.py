"""What a viewer has told (or taught) the algorithm. Kept per viewer, across sessions.

Explicit feedback is shared by every ranker: "Show less of this" scales a topic down, "No videos like
this" removes it. Rankers read it through Session.taste; see rankers/signals.session_preference and
Ranker.candidates. Stored in memory for now (TasteStore), like sessions.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

LESS_FACTOR = 0.4  # each "Show less of this" multiplies the topic's preference by this


@dataclass
class Taste:
    less: Counter[int] = field(default_factory=Counter)  # root_id -> times the viewer asked for less
    blocked: set[int] = field(default_factory=set)       # root_ids the viewer never wants to see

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
        self._tastes.pop(user_id, None)

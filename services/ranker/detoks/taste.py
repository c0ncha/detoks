"""What a viewer has told (or taught) the algorithm. Rebuilt for each request.

Three parts:
- **Steering**, honored only by rankers the viewer can steer (Detoks): "Show less of this" scales a topic
  down, "No videos like this" removes it, and `mix` is the topic balance they set by hand.
- **Learned weights**, one set per ranker, each learned from that ranker's own objective:
  Baseline from watch time (what you watch), Detoks from likes, sends and comments (what you choose).
  Each ranker's `learn()` updates its set; feed.record() calls it for every watch event. Added to the
  viewer's long-run affinity in rankers/signals.session_preference.
- **History**, one per ranker: which clips each ranker has already shown this viewer, in any session,
  so a new feed shows new clips (Ranker.candidates). Per ranker so compare mode stays fair.

The viewer's device stores all of it; device.build_session() rebuilds a Taste for each request.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

LESS_FACTOR = 0.4  # each "Show less of this" multiplies the topic's preference by this


@dataclass
class Taste:
    less: Counter[int] = field(default_factory=Counter)  # root_id -> times the viewer asked for less
    blocked: set[int] = field(default_factory=set)       # root_ids the viewer never wants to see
    mix: dict[int, float] | None = None  # topic shares the viewer set by hand; replaces their affinity
    variety: float = 0.5     # 0 = stick to what I like, 1 = surprise me
    hold: bool = False       # True = only what I set: nothing the viewer does moves the mix
    learn_from: float = 0.0  # otherwise: 0 = what I like, send and comment on; 1 = what I watch
    hidden: set[int] = field(default_factory=set)  # pids that match a rule or a blocked subtopic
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

    def factor(self, root_id: int) -> float:
        return LESS_FACTOR ** self.less[root_id]


FEEDBACK_NOTES = {  # short form for the live strip's "last change"
    "less": "Less {cat}",
    "undo_less": "Back to normal: {cat}",
    "none": "No more {cat}",
    "undo_none": "{cat} allowed again",
    "none_sub": "No more {sub}",
    "undo_none_sub": "{sub} allowed again",
}

FEEDBACK_MESSAGES = {
    "less": "You'll see less {cat}. Undo anytime.",
    "undo_less": "Back to normal for {cat}.",
    "none": "You won't see {cat} videos. Undo anytime.",
    "undo_none": "{cat} videos can show up again.",
    "none_sub": "You won't see {sub} videos. Undo anytime.",
    "undo_none_sub": "{sub} videos can show up again.",
}

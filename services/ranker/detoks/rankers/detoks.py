"""Detoks: relevance plus quality and diversity, minus harm, in a finite daily feed.

The ranking is a pipeline with three extension points. Each maps to a harm in docs/background.md:

  1. FILTERS   drop a video entirely               (parent controls -> harmful content exposure)
  2. TERMS     weighted score terms, summed         (harm penalty, passive-watch fatigue, social signals)
  3. RERANK    reorder the scored list              (MMR diversity + topic cap -> echo chambers)
  plus the FEED POLICY (finite feed, time cap, break cards -> addictive reward loops)

To add a feature, write a function and append it to the matching list in __init__.
"""
from __future__ import annotations

import math
from collections import Counter
from typing import Callable

import numpy as np

from ..catalog import Catalog, Video
from ..harm import FLAG_THRESHOLD
from ..session import Session, WatchEvent
from ..users import UserProfile
from .base import FiniteDailyFeed, RankContext, Ranked, Ranker, Term
from .signals import mmr_rerank, session_preference

Filter = Callable[[UserProfile, Video], bool]  # True = keep


# ---- filters ------------------------------------------------------------------------------
def parent_controls(user: UserProfile, v: Video) -> bool:
    if v.root_id in user.blocked_categories:
        return False
    return not any(v.harm.get(label, 0.0) >= FLAG_THRESHOLD for label in user.blocked_labels)


# ---- score terms (each returns roughly [-1, 1]; weights live in __init__) -------------------
def relevance(ctx: RankContext, v: Video) -> float:
    return ctx.pref.get(v.root_id, 0.0)


def quality(ctx: RankContext, v: Video) -> float:
    """Catalog percentile of social engagement (shares and comments weigh most), in [0, 1]."""
    return ctx.extras["quality_pct"].get(v.pid, 0.5)


def harm_penalty(ctx: RankContext, v: Video) -> float:
    return -v.harm_score


def passive_fatigue(ctx: RankContext, v: Video) -> float:
    """Long autopilot streaks in a category count against more of it (vs. Baseline, which rewards them)."""
    return -min(1.0, ctx.session.passive_streak(v.root_id) / 3)


def social_quality_score(v: Video) -> float:
    return (v.stat("cvm_like_rate") + 5 * v.stat("comment_rate") + 10 * v.stat("forward_rate")
            + 2 * v.stat("collect_rate") - 20 * v.stat("hate_rate"))


class DetoksRanker(Ranker):
    name = "detoks"
    description = "Relevance + quality + diversity - harm; finite daily feed with breaks."

    # Rerank knobs
    MMR_LAMBDA = 0.6          # 1.0 = pure score, 0.0 = pure novelty
    TOPIC_CAP = 2             # max clips per topic in any CAP_WINDOW in a row ...
    CAP_WINDOW = 5            # ... raised for a topic the viewer set to a larger share (topic_cap)
    RECENT_WINDOW = 9         # shown clips the rerank looks back at
    CALIBRATION = 0.5         # how strongly the feed follows the believed topic mix (target_mix)
    # Preference knobs: shares/comments/likes reinforce a topic; passive watch time barely does.
    WATCH_WEIGHT = 0.2
    ACTIVE_WEIGHT = 1.0
    # Persistent learning: only deliberate choices teach Detoks; passive watch time does not.
    ACTION_LEARNING_RATES = {"liked": 0.04, "shared": 0.08, "commented": 0.06}

    def __init__(self, catalog: Catalog, feed_size: int = 20, break_every_minutes: float = 10.0):
        super().__init__(catalog, FiniteDailyFeed(feed_size, break_every_minutes))
        self.filters: list[Filter] = [parent_controls]
        self.terms: list[Term] = [
            Term("relevance", 1.0, relevance),
            Term("quality", 0.4, quality),
            Term("harm_penalty", 1.5, harm_penalty),
            Term("passive_fatigue", 0.5, passive_fatigue),
        ]
        q = np.array([social_quality_score(v) for v in catalog.videos])
        pct = q.argsort().argsort() / max(len(q) - 1, 1)
        self._quality_pct = {v.pid: float(p) for v, p in zip(catalog.videos, pct)}

    def candidates(self, user: UserProfile, session: Session) -> list[Video]:
        return [v for v in super().candidates(user, session) if all(f(user, v) for f in self.filters)]

    def preferences(self, user: UserProfile, session: Session) -> dict[int, float]:
        return session_preference(user, session, self.catalog.root_ids,
                                  watch_weight=self.WATCH_WEIGHT, active_weight=self.ACTIVE_WEIGHT)

    def rank(self, user: UserProfile, session: Session, candidates: list[Video]) -> list[Ranked]:
        pref = self.preferences(user, session)
        ctx = RankContext(user, session, self.catalog, pref, {"quality_pct": self._quality_pct})
        scored = sorted((self.score_terms(self.terms, ctx, v) for v in candidates), key=lambda r: -r.score)
        ranked = mmr_rerank(scored, self.catalog, lam=self.MMR_LAMBDA,
                            recent_pids=session.served[-self.RECENT_WINDOW:],
                            cap=lambda c: self.topic_cap(session, c), window=self.CAP_WINDOW,
                            target=self.target_mix(session, pref, candidates), target_weight=self.CALIBRATION)
        for r in ranked:
            r.why = self.explain(ctx, r)
        return ranked

    def topic_cap(self, session: Session, root_id: int) -> int:
        """The variety limit yields to the viewer: a topic they set to 60% of their mix may fill 3 of 5."""
        wanted = (session.taste.mix or {}).get(root_id, 0.0)
        return max(self.TOPIC_CAP, math.ceil(wanted * self.CAP_WINDOW))

    def target_mix(self, session: Session, pref: dict[int, float], candidates: list[Video]) -> dict[int, float]:
        """The share of the feed each topic should get, so what the app shows as your mix is what you're served.
        Watching a topic on autopilot halves its share at most, unless the viewer set the mix by hand."""
        def autopilot(c: int) -> float:
            return 0.0 if session.taste.mix else min(1.0, session.passive_streak(c) / 3)

        want = {c: pref.get(c, 0.0) * (1 - 0.5 * autopilot(c)) for c in {v.root_id for v in candidates}}
        total = sum(want.values())
        return {c: w / total for c, w in want.items()} if total > 0 else {}

    def learn(self, learned: Counter[int], event: WatchEvent) -> None:
        learned[event.root_id] += sum(r for action, r in self.ACTION_LEARNING_RATES.items() if getattr(event, action))

    INTEREST_THRESHOLD = 0.5  # preference (max = 1) at or above which a topic counts as "one of your interests"

    def explain(self, ctx: RankContext, r: Ranked) -> str:
        cat = r.video.category
        if ctx.pref.get(r.video.root_id, 0.0) >= self.INTEREST_THRESHOLD:
            return f"{cat} is one of your interests."
        return f"Something different to widen your mix: {cat}."

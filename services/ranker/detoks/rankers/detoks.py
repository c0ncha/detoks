"""Detoks: relevance plus quality and diversity, minus harm, in a finite daily feed.

The ranking is a pipeline with three extension points. Each maps to a harm in docs/background.md:

  1. FILTERS   drop a video entirely               (parent controls -> harmful content exposure)
  2. TERMS     weighted score terms, summed         (harm penalty, passive-watch fatigue, social signals)
  3. RERANK    reorder the scored list              (MMR diversity + topic cap -> echo chambers;
                                                    harm limits -> harmful content exposure)
  plus the FEED POLICY (finite feed, time cap, break cards -> addictive reward loops)

To add a feature, write a function and append it to the matching list in __init__.
"""
from __future__ import annotations

import math
from collections import Counter
from typing import Callable

import numpy as np

from ..catalog import Catalog, Video
from ..harm import FLAG_THRESHOLD, HARM_LABELS
from ..session import Session, WatchEvent
from ..taste import Taste
from ..users import UserProfile
from .base import FiniteDailyFeed, RankContext, Ranked, Ranker, Term
from .signals import Limit, mmr_rerank, session_preference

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
    if ctx.session.taste.hold:
        return 0.0
    return -min(1.0, ctx.session.passive_streak(v.root_id) / 3) * (1 - ctx.session.taste.learn_from)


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
    # Harm limits ("a few, never a flood"): flagged clips are limited, not banned, however much they're watched.
    HARM_WINDOW = 10          # in any this many clips in a row ...
    HARM_CAP_PER_LABEL = 1    # ... at most this many flagged for any one label ...
    HARM_CAP_TOTAL = 2        # ... and at most this many flagged at all
    # Preference knobs: shares/comments/likes reinforce a topic; passive watch time does not ...
    WATCH_WEIGHT = 0.0
    ACTIVE_WEIGHT = 1.0
    # ... unless the viewer asks to be read by what they watch (Taste.learn_from = 1):
    WATCH_WEIGHT_MAX = 1.5
    WATCH_LEARNING_RATE = 0.03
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
        self.limits: list[Limit] = [
            Limit(label, lambda v, label=label: v.harm.get(label, 0.0) >= FLAG_THRESHOLD,
                  self.HARM_CAP_PER_LABEL, self.HARM_WINDOW) for label in HARM_LABELS
        ] + [Limit("any", lambda v: v.flagged, self.HARM_CAP_TOTAL, self.HARM_WINDOW)]
        q = np.array([social_quality_score(v) for v in catalog.videos])
        pct = q.argsort().argsort() / max(len(q) - 1, 1)
        self._quality_pct = {v.pid: float(p) for v, p in zip(catalog.videos, pct)}

    def candidates(self, user: UserProfile, session: Session) -> list[Video]:
        hidden = session.taste.hidden
        return [v for v in super().candidates(user, session)
                if v.pid not in hidden and all(f(user, v) for f in self.filters)]

    def preferences(self, user: UserProfile, session: Session) -> dict[int, float]:
        return session_preference(user, session, self.catalog.root_ids,
                                  watch_weight=self.WATCH_WEIGHT + (self.WATCH_WEIGHT_MAX - self.WATCH_WEIGHT)
                                  * session.taste.learn_from, active_weight=self.ACTIVE_WEIGHT)

    def rank(self, user: UserProfile, session: Session, candidates: list[Video]) -> list[Ranked]:
        pref = self.preferences(user, session)
        ctx = RankContext(user, session, self.catalog, pref, {"quality_pct": self._quality_pct})
        scored = sorted((self.score_terms(self.terms, ctx, v) for v in candidates), key=lambda r: -r.score)
        ranked = mmr_rerank(scored, self.catalog, lam=self.MMR_LAMBDA,
                            recent_pids=session.served[-max(self.RECENT_WINDOW, self.HARM_WINDOW - 1):],
                            cap=lambda c: self.topic_cap(session, c), window=self.CAP_WINDOW,
                            target=self.target_mix(session, pref, candidates), target_weight=self.CALIBRATION,
                            limits=self.limits)
        for r in ranked:
            r.why = self.explain(ctx, r)
            r.limit_note = self.limit_note(r)
        return ranked

    def limit_note(self, r: Ranked) -> str:
        """Plain words for the harm limits, shown under "Why this": a flagged clip says it's kept rare, and a clip
        picked because a flagged one was held back says so. Labels are unaudited LLM labels from the clip's text."""
        notes = []
        held = [k.removeprefix("rerank.held.") for k in r.reasons if k.startswith("rerank.held.")]
        if held:
            label = next((h for h in held if h != "any"), None)
            if label:
                notes.append(f"Held back: a clip labeled {_label(label)} ranked higher, but you've had "
                             f"{self.HARM_CAP_PER_LABEL} of those in your last {self.HARM_WINDOW}.")
            else:
                notes.append(f"Held back: a clip with a sensitive label ranked higher, but you've had "
                             f"{self.HARM_CAP_TOTAL} of those in your last {self.HARM_WINDOW}.")
        labels = [_label(k) for k, s in r.video.harm.items() if s >= FLAG_THRESHOLD]
        if labels:
            notes.append(f"Labeled {' and '.join(labels)}. Detoks keeps these to {self.HARM_CAP_PER_LABEL} in "
                         f"{self.HARM_WINDOW} clips, however much you watch them.")
        return " ".join(notes)

    def fit(self, user: UserProfile, session: Session, videos: list[Video]) -> float | None:
        """Match and quality only: what the viewer gets, without the penalties that depend on the last few swipes."""
        if not videos:
            return None
        ctx = RankContext(user, session, self.catalog, self.preferences(user, session), {"quality_pct": self._quality_pct})
        terms = [t for t in self.terms if t.name in ("relevance", "quality")]
        return float(np.mean([self.score_terms(terms, ctx, v).score for v in videos])) / sum(t.weight for t in terms)

    def topic_cap(self, session: Session, root_id: int) -> int:
        """The variety limit yields to the viewer: a topic they set to 60% of their mix may fill 3 of 5."""
        wanted = (session.taste.mix or {}).get(root_id, 0.0)
        variety = session.taste.variety
        cap = 4 if variety < 0.25 else self.TOPIC_CAP if variety <= 0.75 else 1
        return cap if cap == 1 else max(cap, math.ceil(wanted * self.CAP_WINDOW))

    def target_mix(self, session: Session, pref: dict[int, float], candidates: list[Video]) -> dict[int, float]:
        """The share of the feed each topic should get, so what the app shows as your mix is what you're served.
        Watching a topic on autopilot halves its share at most, unless the viewer set the mix by hand."""
        def autopilot(c: int) -> float:
            return 0.0 if session.taste.mix or session.taste.hold else min(1.0, session.passive_streak(c) / 3) * (1 - session.taste.learn_from)

        want = {c: pref.get(c, 0.0) * (1 - 0.5 * autopilot(c)) for c in {v.root_id for v in candidates}}
        # Variety flattens the mix toward even; "stick to what I like" sharpens it. 0.5 leaves it as it is.
        top = max(want.values(), default=0.0) or 1.0
        power = 4 ** (1 - 2 * session.taste.variety) if session.taste.variety != 0.5 else 1.0
        want = {c: (w / top) ** power for c, w in want.items()}
        total = sum(want.values())
        return {c: w / total for c, w in want.items()} if total > 0 else {}

    def learn(self, learned: Counter[int], event: WatchEvent, taste: Taste) -> None:
        learned[event.root_id] += sum(r for action, r in self.ACTION_LEARNING_RATES.items() if getattr(event, action))
        if not event.skipped:  # only as far as the viewer moved "learn from" toward what they watch
            learned[event.root_id] += taste.learn_from * self.WATCH_LEARNING_RATE * min(event.watch_ratio, 1.0)

    def _natural_share(self, user: UserProfile, root_id: int) -> float:
        """The topic's share of the starting point, before the viewer edited anything."""
        return user.pref(root_id) / sum(user.pref(c) for c in self.catalog.root_ids)

    INTEREST_THRESHOLD = 0.5  # preference (max = 1) at or above which a topic counts as "one of your interests"

    def explain(self, ctx: RankContext, r: Ranked) -> str:
        cat = r.video.category
        mix = ctx.session.taste.mix
        if mix and mix.get(r.video.root_id, 0.0) > 1.2 * self._natural_share(ctx.user, r.video.root_id):
            return f"You turned up {cat}."
        if ctx.pref.get(r.video.root_id, 0.0) >= self.INTEREST_THRESHOLD:
            return f"{cat} is one of your interests."
        return f"Something different to widen your mix: {cat}."


def _label(name: str) -> str:
    return name.replace("_", " ")

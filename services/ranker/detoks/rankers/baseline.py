"""Baseline ("typical feed"): stands in for current platforms. Maximizes predicted watch time in an endless feed.

Watch time this session feeds straight back into preference (the reinforcement loop we critique),
and there is no diversity, harm handling or stopping point.
"""
from __future__ import annotations

from collections import Counter

from ..catalog import Catalog, Video
from ..session import Session, WatchEvent
from ..taste import Taste
from ..users import UserProfile
from .base import EndlessFeed, RankContext, Ranked, Ranker, Term
from .signals import session_preference

WATCH_REINFORCEMENT = 1.5  # how strongly this session's watch time pulls toward more of the same
EXPLORE_EVERY = 5
EXPLORE_AHEAD = 20  # how far ahead exploration is planned; more than any one answer needs
WATCH_LEARNING_RATE = 0.03  # persistent: affinity added per video, x watch ratio (capped at 1)


def predicted_watch_seconds(ctx: RankContext, v: Video) -> float:
    # Expected watch = duration x the video's typical completion x how much this user likes the topic.
    return v.duration * v.stat("mean_watch_ratio", 0.3) * (0.2 + 1.6 * ctx.pref.get(v.root_id, 0.0))


class BaselineRanker(Ranker):
    name = "baseline"
    description = "Maximize predicted watch time; endless feed."
    steerable = False  # it stands in for feeds that learn from you but that you can't edit

    def __init__(self, catalog: Catalog):
        super().__init__(catalog, EndlessFeed())
        self.terms = [Term("predicted_watch_seconds", 1.0, predicted_watch_seconds)]

    def candidates(self, user: UserProfile, session: Session) -> list[Video]:
        fresh = super().candidates(user, session)
        if fresh:
            return fresh
        # Endless: once everything is seen, recycle the least recently served half.
        last = {pid: i for i, pid in enumerate(session.served)}
        pool = sorted(self.playable(session), key=lambda v: last.get(v.pid, -1))
        return pool[: max(1, len(pool) // 2)]

    def preferences(self, user: UserProfile, session: Session) -> dict[int, float]:
        return session_preference(user, session, self.catalog.root_ids, watch_weight=WATCH_REINFORCEMENT)

    def rank(self, user: UserProfile, session: Session, candidates: list[Video]) -> list[Ranked]:
        pref = self.preferences(user, session)
        ctx = RankContext(user, session, self.catalog, pref)
        ranked = sorted((self.score_terms(self.terms, ctx, v) for v in candidates), key=lambda r: -r.score)
        ranked = self._explore(session, ranked)
        for r in ranked:
            r.why = self.explain(ctx, r)
        return ranked

    def _explore(self, session: Session, ranked: list[Ranked]) -> list[Ranked]:
        """Every EXPLORE_EVERY-th clip tests a topic the viewer has been shown least, as real feeds do to find out
        what holds attention. Without it a new viewer would only ever see the topic with the longest clips."""
        shown = Counter(self.catalog.get(p).root_id for p in [*session.taste.history_for(self.name), *session.served]
                        if p in self.catalog)
        out, rest = [], list(ranked)
        for place in range(len(session.served) + 1, len(session.served) + 1 + min(EXPLORE_AHEAD, len(rest))):
            i = min(range(len(rest)), key=lambda k: shown[rest[k].video.root_id]) if place % EXPLORE_EVERY == 0 else 0
            r = rest.pop(i)
            if i:
                r.reasons["rerank.explore"] = 1.0
            shown[r.video.root_id] += 1
            out.append(r)
        return out + rest

    def learn(self, learned: Counter[int], event: WatchEvent, taste: Taste) -> None:
        # What you watch is what you get: every second watched pulls future sessions toward the topic.
        # A skip teaches nothing (it isn't watching).
        if not event.skipped:
            learned[event.root_id] += WATCH_LEARNING_RATE * min(event.watch_ratio, 1.0)

    def explain(self, ctx: RankContext, r: Ranked) -> str:
        if "rerank.explore" in r.reasons:
            return f"Testing whether you'll watch {r.video.category}."
        # Honest about the objective: it is a watch-time prediction, reinforced by what you watched.
        why = f"Picked because you're likely to watch it for about {r.reasons['predicted_watch_seconds']:.0f} seconds."
        mins = ctx.session.seconds_by_category()[r.video.root_id] / 60
        if mins >= 0.5:
            why += f" You've watched {mins:.0f} min of {r.video.category} this session, so you get more."
        return why

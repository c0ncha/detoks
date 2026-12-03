"""The shared ranker interface and feed policies.

A ranker has two jobs, kept separate so features can be added to either one:

  rank(user, session, candidates) -> list[Ranked]   what to show next, in order
  policy.status(session)          -> FeedStatus     whether to keep going, show a break, or end

Every Ranked item carries `reasons` (score term -> weighted contribution; they sum to `score`) so the UI
can show "why am I seeing this" and the simulation can attribute effects to individual terms. Keys
starting with "rerank." are diagnostics from a rerank step and are not part of the sum.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from collections import Counter
from typing import Callable, Literal

from ..catalog import Catalog, Video
from ..session import Session, WatchEvent
from ..taste import Taste
from ..users import UserProfile


@dataclass
class RankContext:
    """Everything a score term can read for one rank() call. Computed once per call, not per video."""
    user: UserProfile
    session: Session
    catalog: Catalog
    pref: dict[int, float] = field(default_factory=dict)   # root_id -> [0, 1] preference this session
    extras: dict = field(default_factory=dict)              # per-call values a new term needs


# A score term maps (context, video) to a number. Rankers combine weighted terms.
ScoreFn = Callable[[RankContext, Video], float]


@dataclass
class Term:
    name: str
    weight: float
    fn: ScoreFn


@dataclass
class Ranked:
    video: Video
    score: float
    reasons: dict[str, float] = field(default_factory=dict)
    why: str = ""  # one plain-language sentence for the viewer ("Why this"); set by Ranker.explain
    limit_note: str = ""  # Detoks harm limits: why a flagged clip is rare, or that one was held back here


@dataclass
class FeedStatus:
    state: Literal["ok", "break", "ended"]
    reason: str = ""            # machine-readable: "", "break_interval", "time_cap", "feed_complete"
    message: str = ""           # shown to the user
    minutes_watched: float = 0.0
    served: int = 0
    feed_size: int | None = None
    cap_minutes: float | None = None
    set_number: int = 1


class FeedPolicy(ABC):
    @abstractmethod
    def status(self, session: Session) -> FeedStatus: ...


class EndlessFeed(FeedPolicy):
    """Baseline: never stops, never suggests a break."""

    def status(self, session: Session) -> FeedStatus:
        return FeedStatus("ok", minutes_watched=session.minutes_watched, served=len(session.served))


@dataclass
class FiniteDailyFeed(FeedPolicy):
    """Detoks: videos come in sets, with an optional user-set time cap and periodic break cards.

    A set ends the feed until the viewer asks for the next one (Session.sets_done). The simulation never asks, so
    there one set stands in for one day.
    """
    default_feed_size: int = 20
    break_every_minutes: float = 10.0

    def status(self, session: Session) -> FeedStatus:
        size = session.settings.feed_size or self.default_feed_size
        cap = session.settings.daily_cap_minutes
        mins = session.minutes_watched
        base = dict(minutes_watched=mins, served=len(session.served), feed_size=size, cap_minutes=cap,
                    set_number=session.sets_done + 1)
        if cap is not None and mins >= cap:
            return FeedStatus("ended", "time_cap", f"You hit your {cap:g}-minute limit for today.", **base)
        if len(session.served) >= size * (session.sets_done + 1):
            return FeedStatus("ended", "feed_complete", f"That's {size} clips.", **base)
        if mins - session.last_break_at_minutes >= self.break_every_minutes:
            return FeedStatus("break", "break_interval",
                              f"You've been watching for {mins:.0f} minutes. Stretch, text a friend, or keep going.",
                              **base)
        return FeedStatus("ok", **base)


class Ranker(ABC):
    name: str = ""
    description: str = ""
    steerable: bool = True  # False: the viewer's feedback, mix and rules do nothing (a typical feed offers none)

    def __init__(self, catalog: Catalog, policy: FeedPolicy):
        self.catalog = catalog
        self.policy = policy

    def candidates(self, user: UserProfile, session: Session) -> list[Video]:
        """Videos eligible for the next batch: playable, not in a topic the viewer blocked, not served this
        session, and not shown by this ranker in an earlier session. Once the viewer has seen everything,
        the half they saw longest ago comes back."""
        today = [v for v in self.playable(session) if v.pid not in session.seen]
        before = session.taste.history_for(self.name)
        new = [v for v in today if v.pid not in before]
        if new or not today:
            return new
        oldest_first = sorted(today, key=lambda v: before[v.pid])
        return oldest_first[: max(1, len(oldest_first) // 2)]

    def playable(self, session: Session) -> list[Video]:
        blocked = session.taste.blocked
        return [v for v in self.catalog.videos if v.has_clip and v.root_id not in blocked]

    @abstractmethod
    def rank(self, user: UserProfile, session: Session, candidates: list[Video]) -> list[Ranked]:
        """Return candidates (or a subset, if some are filtered out) in display order."""

    def preferences(self, user: UserProfile, session: Session) -> dict[int, float]:
        """Topic -> preference (max = 1) this ranker would use right now. Shown live in the app."""
        from .signals import session_preference
        return session_preference(user, session, self.catalog.root_ids)

    def learn(self, learned: Counter[int], event: WatchEvent, taste: Taste) -> None:
        """Update this ranker's persistent per-viewer topic weights (Taste.learned) from one watch event.
        Learn from the ranker's own objective. Default: learn nothing."""

    def fit(self, user: UserProfile, session: Session, videos: list[Video]) -> float | None:
        """How well these clips match the viewer on average, 0 to 1, or None if the ranker has no such notion."""
        return None

    def explain(self, ctx: RankContext, r: Ranked) -> str:
        """One sentence telling the viewer why this video was picked. Override per ranker."""
        return ""

    @staticmethod
    def score_terms(terms: list[Term], ctx: RankContext, v: Video) -> Ranked:
        reasons = {t.name: round(t.weight * t.fn(ctx, v), 4) for t in terms}
        return Ranked(v, sum(reasons.values()), reasons)

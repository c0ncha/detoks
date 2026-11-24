"""Serving a feed: ask the policy whether to continue, rank candidates, record what was served.

The API and the simulation both go through next_batch(), so they exercise the same code path.
record() is the one place a watch event enters a session and teaches the ranker (Taste.learned).
"""
from __future__ import annotations

from dataclasses import dataclass

from .rankers import FeedStatus, Ranked, Ranker
from .session import Session, WatchEvent


@dataclass
class Batch:
    items: list[Ranked]
    status: FeedStatus


def next_batch(ranker: Ranker, session: Session, n: int = 5) -> Batch:
    status = ranker.policy.status(session)
    if status.state == "ended":
        return Batch([], status)
    if status.state == "break":
        session.breaks_shown += 1
        session.last_break_at_minutes = session.minutes_watched
    if status.feed_size is not None:
        n = min(n, status.feed_size - len(session.served))
    ranked = ranker.rank(session.user, session, ranker.candidates(session.user, session))[:n]
    session.served.extend(r.video.pid for r in ranked)
    return Batch(ranked, status)


def record(ranker: Ranker, session: Session, event: WatchEvent, category: str) -> None:
    """Add a watch event, let the ranker learn from it, and note how its belief about the topic moved."""
    before = ranker.preferences(session.user, session).get(event.root_id, 0.0)
    session.record(event)
    ranker.learn(session.taste.learned_for(ranker.name), event)
    after = ranker.preferences(session.user, session).get(event.root_id, 0.0)
    session.last_change = change_note(event, category, after - before)


def change_note(event: WatchEvent, category: str, delta: float) -> str:
    verb = ("Sent" if event.shared else "Liked" if event.liked else "Commented on" if event.commented
            else "Skipped" if event.skipped else "Watched")
    effect = f"more {category}" if delta > 1e-4 else f"less {category}" if delta < -1e-4 else "no change"
    return f"{verb} {category} → {effect}"

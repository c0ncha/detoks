"""Serving a feed: ask the policy whether to continue, rank candidates, record what was served.

The API calls plan() (pure) and the simulation next_batch() (plan + mark as served), so both run the same ranking.
record() is the one place a watch event enters a session and teaches the ranker (Taste.learned).
Every batch carries a Decision (what was considered, filtered and picked) for the app's
"Behind the scenes" view.
"""
from __future__ import annotations

from dataclasses import dataclass

from .rankers import FeedStatus, Ranked, Ranker
from .session import Session, WatchEvent


@dataclass
class Pool:
    """Where every clip in the catalog stood for one decision. Each clip counts once, in this order."""
    total: int       # playable clips in the catalog
    hidden: int      # in a topic the viewer chose "No videos like this" for
    watched: int     # already seen: this session, or shown by this ranker in an earlier one
    filtered: int    # removed by the ranker's own rules (e.g. Detoks parent controls)
    considered: int  # what rank() scored


@dataclass
class Decision:
    pool: Pool
    ranked: list[Ranked]        # the full ranking, in display order
    score_rank: dict[int, int]  # pid -> 1-based rank by raw score, before any rerank
    picked: int                 # how many from the top were served
    served_before: int          # clips served before this decision


@dataclass
class Batch:
    items: list[Ranked]
    status: FeedStatus
    decision: Decision | None = None


def decide(ranker: Ranker, session: Session, n: int) -> Decision:
    candidates = ranker.candidates(session.user, session)
    ranked = ranker.rank(session.user, session, candidates)
    by_score = sorted(ranked, key=lambda r: -r.score)
    return Decision(_pool(ranker, session, candidates), ranked,
                    {r.video.pid: i for i, r in enumerate(by_score, 1)}, min(n, len(ranked)), len(session.served))


def _pool(ranker: Ranker, session: Session, candidates: list) -> Pool:
    clips = [v for v in ranker.catalog.videos if v.has_clip]
    considered = {v.pid for v in candidates}
    blocked, seen = session.taste.blocked, session.seen | set(session.taste.history_for(ranker.name))
    hidden = sum(v.root_id in blocked for v in clips)
    watched = sum(v.root_id not in blocked and v.pid in seen and v.pid not in considered for v in clips)
    return Pool(len(clips), hidden, watched, len(clips) - hidden - watched - len(considered), len(considered))


def plan(ranker: Ranker, session: Session, n: int = 5) -> Batch:
    """What comes next. Changes nothing, so the app can ask again after every action."""
    status = ranker.policy.status(session)
    if status.state == "ended":
        return Batch([], status)
    if status.feed_size is not None:
        n = min(n, status.feed_size * status.set_number - len(session.served))
    decision = decide(ranker, session, n)
    return Batch(decision.ranked[:decision.picked], status, decision)


def next_batch(ranker: Ranker, session: Session, n: int = 5) -> Batch:
    """plan(), then mark it all as served (the simulation's viewers reach every clip)."""
    batch = plan(ranker, session, n)
    if batch.status.state == "break":
        session.breaks_shown += 1
        session.last_break_at_minutes = session.minutes_watched
    session.served.extend(r.video.pid for r in batch.items)
    session.taste.remember_shown(ranker.name, [r.video.pid for r in batch.items])
    return batch


def record(ranker: Ranker, session: Session, event: WatchEvent, category: str) -> None:
    """Add a watch event, let the ranker learn from it, and note how its belief about the topic moved, if it did."""
    before = _share(ranker, session, event.root_id)
    session.record(event)
    _learn(ranker, session, event)
    after = _share(ranker, session, event.root_id)
    if abs(after - before) > CHANGED:  # otherwise the last real change stays up
        session.last_change = change_note(event, category, after - before)


CHANGED = 5e-4  # share moves smaller than this aren't worth telling anyone about


def _share(ranker: Ranker, session: Session, root_id: int) -> float:
    """The topic's share of the believed mix. (Preferences alone are scaled to max = 1, so the top topic can't rise.)"""
    prefs = ranker.preferences(session.user, session)
    return prefs.get(root_id, 0.0) / (sum(prefs.values()) or 1.0)


def _learn(ranker: Ranker, session: Session, event: WatchEvent) -> None:
    if len(session.events) > session.taught_from and not session.taste.hold:  # earlier events are already part of the viewer's own mix
        ranker.learn(session.taste.learned_for(ranker.name), event, session.taste)


def change_note(event: WatchEvent, category: str, delta: float) -> str:
    verb = ("Sent" if event.shared else "Liked" if event.liked else "Commented on" if event.commented
            else "Skipped" if event.skipped else "Watched")
    effect = f"more {category}" if delta > 0 else f"less {category}"
    return f"{verb} {category} → {effect}"

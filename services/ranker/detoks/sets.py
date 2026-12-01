"""The honest summary shown after each set: what it was, how the next one compares, and one thing to remember."""
from __future__ import annotations

from collections import Counter

from .catalog import Video
from .feed import decide
from .rankers import Ranker
from .session import Session


def set_summary(ranker: Ranker, session: Session) -> dict | None:
    size = ranker.policy.status(session).feed_size
    if not size:
        return None  # endless feeds have no sets
    catalog = ranker.catalog
    start = size * session.sets_done
    clips = [catalog.get(p) for p in session.served[start:start + size] if p in catalog]
    pids = {v.pid for v in clips}
    events = [e for e in session.events if e.pid in pids]
    seconds: Counter[int] = Counter()
    for e in events:
        seconds[e.root_id] += e.watch_seconds

    upcoming = decide(ranker, session, size)
    nxt = [r.video for r in upcoming.ranked[:size]]
    name = catalog.category_names
    top = max(seconds, key=seconds.__getitem__) if seconds else None
    return {
        "number": session.sets_done + 1,
        "clips": len(clips),
        "seconds": round(sum(seconds.values()), 1),
        "catalog": sum(v.has_clip for v in catalog.videos),
        "seconds_by_topic": [{"root_id": c, "category": name[c], "seconds": round(s, 1)} for c, s in seconds.most_common()],
        # Both measured now, by the same score, so they can be compared.
        "fit": ranker.fit(session.user, session, clips),
        "next_fit": ranker.fit(session.user, session, nxt),
        "top": {"root_id": top, "category": name[top]} if top is not None else None,
        "try_topic": _other_topic(session, seconds, [r.video for r in upcoming.ranked], name, top),
        "quiz": _quiz(events, clips, [r.video for r in upcoming.ranked]),
    }


def _other_topic(session: Session, seconds: Counter, candidates: list[Video], name: dict[int, str], top: int | None):
    """The topic they've watched least that the ranker still has clips for."""
    left = {v.root_id for v in candidates} - {top}
    if not left:
        return None
    c = min(left, key=lambda c: (seconds[c] + session.past_seconds[c], -sum(v.root_id == c for v in candidates), c))
    return {"root_id": c, "category": name[c]}


def _quiz(events, clips: list[Video], unseen: list[Video]) -> dict | None:
    """Which of these did you just watch? One clip they really watched, from the middle of the set, and two they
    have never been shown: one on the same topic, so the topic alone doesn't give it away."""
    watched = {e.pid for e in events if not e.skipped}
    mine = [v for v in clips if v.pid in watched]
    if not mine:
        return None
    answer = mine[len(mine) // 2]
    decoys: list[Video] = []
    for v in sorted(unseen, key=lambda v: (v.root_id != answer.root_id, v.pid)):
        if v.caption in {answer.caption, *(d.caption for d in decoys)} or (decoys and v.root_id == answer.root_id):
            continue
        decoys.append(v)
        if len(decoys) == 2:
            break
    if len(decoys) < 2:
        return None
    options = sorted([answer, *decoys], key=lambda v: v.pid)
    return {"answer": answer.pid, "options": [{"pid": v.pid, "title": v.caption} for v in options]}

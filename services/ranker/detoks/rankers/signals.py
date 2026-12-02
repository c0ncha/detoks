"""Building blocks shared by rankers: preference estimates and diversity reranking."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from typing import Callable

import numpy as np

from ..catalog import Catalog, Video
from ..session import Session
from ..users import UserProfile
from .base import Ranked


# Evidence needed before this session's behavior outweighs the long-run profile: without these, one clip or one
# like would count as 100% of what the viewer did and take the profile over.
PRIOR_SECONDS = 30.0
PRIOR_ACTIONS = 2.0
# Harder things to do say more about what someone wants (Detoks; Baseline gives actions no weight at all).
ACTION_WEIGHTS = {"liked": 1.0, "commented": 1.5, "shared": 2.0}


def session_preference(user: UserProfile, session: Session, root_ids: list[int],
                       watch_weight: float = 0.0, active_weight: float = 0.0) -> dict[int, float]:
    """Blend long-run affinity with what happened this session; returns root_id -> [0, 1] (max = 1).

    What this ranker learned about the viewer in earlier sessions (Taste.learned) adds to affinity.
    The viewer's "Show less" feedback scales a topic down *after* normalizing, so it bites even on
    their favorite topic.

    watch_weight:  how much raw watch time this session reinforces a category (Baseline: high).
    active_weight: how much likes/shares/comments reinforce a category (Detoks: high).
    Under "what I set" (Taste.hold) nothing the viewer does counts.
    A mix the viewer set by hand replaces affinity, and earlier events no longer count (Session.taught_from).
    Skipped clips add no watch time here: a skip is not a vote for its topic (it still counts as time spent).
    """
    secs: Counter[int] = Counter()
    events = [] if session.taste.hold else session.events[session.taught_from:]
    for e in events:
        if not e.skipped:
            secs[e.root_id] += e.watch_seconds
    total_secs = sum(secs.values()) + PRIOR_SECONDS
    active: Counter[int] = Counter()
    for e in events:
        active[e.root_id] += sum(w for action, w in ACTION_WEIGHTS.items() if getattr(e, action))
    total_active = sum(active.values()) + PRIOR_ACTIONS
    learned = session.taste.learned_for(session.ranker)
    mix = session.taste.mix
    total_pref = sum(user.pref(c) for c in root_ids) or 1.0  # shares of the topics this catalog actually has
    raw = {
        c: (user.pref(c) / total_pref if mix is None else mix.get(c, 0.0)) + learned[c] + watch_weight * secs[c] / total_secs + active_weight * active[c] / total_active
        for c in root_ids
    }
    top = max(raw.values(), default=1.0) or 1.0
    return {c: w / top * session.taste.factor(c) for c, w in raw.items()}


CALIBRATION_WINDOW = 10


@dataclass(frozen=True)
class Limit:
    """At most `cap` clips matching `member` in any `window` clips in a row (Detoks harm limits)."""
    name: str
    member: Callable[[Video], bool]
    cap: int
    window: int


def mmr_rerank(items: list[Ranked], catalog: Catalog, lam: float = 0.7, recent_pids: list[int] | None = None,
               cap: Callable[[int], int] | None = None, window: int = 5,
               target: dict[int, float] | None = None, target_weight: float = 0.0,
               limits: list[Limit] | None = None) -> list[Ranked]:
    """Maximal Marginal Relevance over visual embeddings, with an optional per-topic cap.

    Each step picks argmax  lam * score_norm - (1 - lam) * max_sim(selected + recent), skipping topics that
    already fill cap(root_id) of the last `window` clips (recently shown ones included). When every remaining
    topic is at its cap the best clip goes anyway, so a small catalog never runs dry.

    target (root_id -> share, summing to 1) calibrates the feed: a topic that has had less than its share of the
    last CALIBRATION_WINDOW clips gets a boost, one that has had more is held back.

    limits are stricter than the topic cap: a clip that would break one waits, even if that means breaking the
    topic cap; only when nothing else is left does it go anyway. When the clip the rerank would otherwise have
    picked is held back by a limit, the clip picked instead gets `rerank.held.<limit name>` = 1. recent_pids must
    reach back at least window - 1 clips for a limit to see the clips shown before this request.
    """
    if not items:
        return []
    scores = np.array([r.score for r in items])
    span = scores.max() - scores.min()
    norm = (scores - scores.min()) / span if span > 0 else np.ones_like(scores)
    emb = catalog.embeddings_for([r.video.pid for r in items])
    recent = [p for p in (recent_pids or []) if p in catalog]
    max_sim = (emb @ catalog.embeddings_for(recent).T).max(axis=1) if recent else np.full(len(items), -np.inf)

    roots = np.array([r.video.root_id for r in items])
    caps = {int(c): cap(int(c)) for c in set(roots)} if cap else {}
    last = [catalog.get(p).root_id for p in recent][-(window - 1):]  # topics of the clips just before the next one
    lately = [catalog.get(p).root_id for p in recent]
    share = np.array([(target or {}).get(int(c), 0.0) for c in roots])
    limits = limits or []
    member = [np.array([lim.member(r.video) for r in items], dtype=bool) for lim in limits]
    had_member = [[lim.member(catalog.get(p)) for p in recent] for lim in limits]  # recent clips, then picks
    left = np.ones(len(items), dtype=bool)
    out: list[Ranked] = []
    for _ in items:
        sim = np.where(np.isfinite(max_sim), max_sim, 0.0)
        value = lam * norm - (1 - lam) * sim
        if target:
            had = Counter(lately)
            owed = share * (len(lately) + 1) - np.array([had[int(c)] for c in roots])
            value = value + target_weight * owed
        mmr = np.where(left, value, -np.inf)
        full = [c for c, n in Counter(last).items() if c in caps and n >= caps[c]]
        allowed = np.where(np.isin(roots, full), -np.inf, mmr)
        best = allowed if np.isfinite(allowed).any() else mmr  # the pick without limits
        at_limit = [k for k, lim in enumerate(limits) if sum(had_member[k][-(lim.window - 1):]) >= lim.cap]
        held = np.zeros(len(items), dtype=bool)
        for k in at_limit:
            held |= member[k]
        i = next((int(np.argmax(v)) for v in (np.where(held, -np.inf, allowed), np.where(held, -np.inf, mmr), best)
                  if np.isfinite(v).any()), 0)
        if (j := int(np.argmax(best))) != i and held[j]:
            for k in at_limit:
                if member[k][j]:
                    items[i].reasons[f"rerank.held.{limits[k].name}"] = 1.0
        for k in range(len(limits)):
            had_member[k].append(bool(member[k][i]))
        items[i].reasons["rerank.similarity_to_recent"] = round(float(sim[i]), 4)
        out.append(items[i])
        left[i] = False
        last = (last + [int(roots[i])])[-(window - 1):]
        lately = (lately + [int(roots[i])])[-(CALIBRATION_WINDOW - 1):]
        max_sim = np.maximum(max_sim, emb @ emb[i])
    return out

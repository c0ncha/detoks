"""What one action is worth: how many points of the feed a topic gains from it, on a profile with no taste yet.

Measured by running the ranker, not written down, so the numbers the app shows can't drift from what it does.
"""
from __future__ import annotations

from .feed import record
from .rankers import Ranker
from .session import Session, WatchEvent
from .taste import Taste
from .users import PERSONAS

LEARN_FROM = (0, 0.5, 1)  # the slider positions reported
ACTIONS = ("watched", "liked", "commented", "shared")


def worth(ranker: Ranker) -> list[dict]:
    videos = sorted(ranker.catalog.videos, key=lambda v: (v.duration, v.pid))
    clip = videos[len(videos) // 2]  # a clip of typical length, watched to the end; other actions without watching

    def share(session: Session) -> float:
        prefs = ranker.preferences(session.user, session)
        return prefs[clip.root_id] / sum(prefs.values())

    def gain(action: str, learn_from: float, hold: bool) -> float:
        s = Session(PERSONAS["you"], ranker.name, taste=Taste(learn_from=learn_from, hold=hold))
        before = share(s)
        seconds = clip.duration if action == "watched" else 0.0
        record(ranker, s, WatchEvent(clip.pid, clip.root_id, clip.duration, seconds,
                                     **({} if action == "watched" else {action: True})), clip.category)
        return round(100 * (share(s) - before), 1)

    settings = [(x, False) for x in LEARN_FROM] + [(0, True)] if ranker.steerable else [(0, False)]
    return [{"learn_from": x, "hold": h, **{a: gain(a, x, h) for a in ACTIONS}} for x, h in settings]

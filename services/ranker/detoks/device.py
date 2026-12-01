"""What a viewer's device sends with every request, and how it becomes a Session.

The API stores nothing about anyone. The device holds the profile (what the viewer did and how they steer their
feed) and sends it each time; build_session() replays it. The same request always gets the same answer, two
visitors can't affect each other, and any clip the viewer hasn't reached can be picked again: leave it out of
`shown` and the next answer re-ranks it. That is how edits show up on the next swipe.

A profile can outlive a catalog, so clips that no longer exist are skipped, never an error.
"""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from .catalog import Catalog
from .feed import record
from .rankers import Ranker
from .rules import MAX_RULES, MAX_WORDS, matching
from .session import Session, SessionSettings, WatchEvent
from .taste import FEEDBACK_NOTES, Taste
from .users import UserProfile

MAX_EVENTS = 1000   # the app keeps the most recent 400 (apps/web/lib/viewer.ts)
MAX_PIDS = 5000


class EventIn(BaseModel):
    """One clip the viewer reached. The device keeps one per clip and updates it in place."""
    pid: int
    watch_seconds: float = Field(ge=0, le=36_000)
    liked: bool = False
    shared: bool = False
    commented: bool = False
    hated: bool = False


class SteerIn(BaseModel):
    """How the viewer steers their feed. Rankers with steerable=False (Baseline) ignore all of it."""
    less: dict[int, int] = Field(default_factory=dict, max_length=100)  # root_id -> times "Show less" was pressed
    blocked_subtopics: list[Annotated[str, Field(max_length=MAX_WORDS)]] = Field(default_factory=list, max_length=100)
    blocked: list[int] = Field(default_factory=list, max_length=100)
    # Topic shares the viewer set by hand. They replace the persona's affinity and everything learned before the
    # edit; events from index mix_since of this feed onward still teach.
    mix: dict[int, float] | None = Field(default=None, max_length=100)
    mix_since: int = Field(default=0, ge=0)
    past_since: int = Field(default=0, ge=0)  # the same for `past`: earlier-feed events from here on still teach
    variety: float = Field(default=0.5, ge=0, le=1)
    learn_from: float = Field(default=0.0, ge=0, le=1)
    hold: bool = False  # "Learn from: what I set"
    rules: list[Annotated[str, Field(max_length=MAX_WORDS)]] = Field(default_factory=list, max_length=MAX_RULES)


class FeedbackIn(BaseModel):
    """The button the viewer just pressed, already applied to `steer`; used only to word the confirmation."""
    pid: int
    kind: Literal["less", "undo_less", "none", "undo_none", "none_sub", "undo_none_sub"]


class DeviceIn(BaseModel):
    user_id: str = Field(examples=["bob"])
    ranker: str = Field(examples=["detoks"])
    n: int = Field(default=5, ge=1, le=20)
    past: list[EventIn] = Field(default_factory=list, max_length=MAX_EVENTS)     # earlier feeds, oldest first
    history: list[int] = Field(default_factory=list, max_length=MAX_PIDS)        # shown in earlier feeds, oldest first
    events: list[EventIn] = Field(default_factory=list, max_length=MAX_EVENTS)   # this feed, oldest first
    shown: list[int] = Field(default_factory=list, max_length=MAX_PIDS)          # this feed: clips to keep, in order
    last_break_minutes: float = 0.0
    sets_done: int = Field(default=0, ge=0, le=1000)
    daily_cap_minutes: float | None = None
    feed_size: int | None = None
    steer: SteerIn = Field(default_factory=SteerIn)
    feedback: FeedbackIn | None = None


def _event(e: EventIn, catalog: Catalog) -> WatchEvent:
    v = catalog.get(e.pid)
    return WatchEvent(root_id=v.root_id, duration=v.duration, **e.model_dump())


def build_session(body: DeviceIn, user: UserProfile, ranker: Ranker) -> Session:
    catalog, taste = ranker.catalog, Taste()
    s = Session(user, ranker.name, SessionSettings(body.daily_cap_minutes, body.feed_size), taste=taste,
                last_break_at_minutes=body.last_break_minutes, sets_done=body.sets_done)

    mix = body.steer.mix if ranker.steerable else None
    if ranker.steerable:
        taste.less.update({c: max(0, n) for c, n in body.steer.less.items()})
        taste.blocked.update(body.steer.blocked)
        taste.variety, taste.learn_from = body.steer.variety, body.steer.learn_from
        taste.hold = body.steer.hold
        taste.hidden = set().union(*(matching(words, catalog) for words in body.steer.rules))
        subs = set(body.steer.blocked_subtopics)
        taste.hidden |= {v.pid for v in catalog.videos if v.subtopic and v.subtopic in subs}
    total = sum(max(0.0, w) for w in mix.values()) if mix else 0.0
    if total > 0:
        taste.mix = {c: max(0.0, w) / total for c, w in mix.items()}
        s.taught_from = body.steer.mix_since
    learned = taste.learned_for(ranker.name)
    for i, e in enumerate(body.past):
        if e.pid in catalog:
            ev = _event(e, catalog)
            s.past_seconds[ev.root_id] += ev.watch_seconds
            if not taste.hold and (taste.mix is None or i >= body.steer.past_since):
                ranker.learn(learned, ev, taste)

    taste.remember_shown(ranker.name, body.history)
    s.served = list(body.shown)
    for i, e in enumerate(body.events):
        if e.pid in catalog:
            ev = _event(e, catalog)
            record(ranker, s, ev, catalog.get(e.pid).category)
            if i < s.taught_from:
                s.last_change = ""  # already part of the mix the viewer set: no longer a change to report
        elif i < s.taught_from:
            s.taught_from -= 1  # a vanished clip shifts where teaching resumes
    if body.feedback and ranker.steerable and body.feedback.pid in catalog:
        v = catalog.get(body.feedback.pid)
        s.last_change = FEEDBACK_NOTES[body.feedback.kind].format(cat=v.category, sub=v.subtopic or v.category)
    return s

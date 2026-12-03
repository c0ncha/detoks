"""Ranking API. Run: uvicorn detoks.api:app --reload --port 8000  (or `make ranker`).

  POST /feed    the device's profile (device.py)  -> the next clips, feed status, and what the ranker believes
  POST /recap   the same body                     -> end-of-feed summary
Both are pure: the API stores nothing about a viewer, so any instance can answer any request.
Interactive docs at /docs.
"""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

from . import clips, config
from .catalog import Catalog
from .device import DeviceIn, build_session
from .feed import Decision, plan
from .harm import HARM_LABELS
from .metrics import session_summary
from .sets import set_summary
from .worth import worth
from .rules import MAX_WORDS, matching
from .rankers import FeedStatus, Ranked, make_rankers
from .session import Session
from .taste import FEEDBACK_MESSAGES
from .users import PERSONAS, UserProfile, load_dataset_users


# ---- request / response models --------------------------------------------------------------
class StatusOut(BaseModel):
    state: str
    reason: str
    message: str
    minutes_watched: float
    served: int
    feed_size: int | None
    cap_minutes: float | None
    set_number: int


class ItemOut(BaseModel):
    pid: int
    clip_url: str
    title: str
    root_id: int
    category: str
    subtopic: str
    duration: float
    score: float
    reasons: dict[str, float]
    why: str
    limit_note: str = ""  # Detoks harm limits, shown under "Why this"
    harm: dict[str, float]
    flagged: bool


class PoolOut(BaseModel):
    total: int
    hidden: int
    watched: int
    filtered: int
    considered: int


class CandidateOut(BaseModel):
    pid: int
    title: str
    category: str
    score: float
    reasons: dict[str, float]
    position: int     # 1-based place in the final order
    score_rank: int   # 1-based place by raw score; differs from position when a rerank moved it
    picked: bool


class DecisionOut(BaseModel):
    pool: PoolOut
    shortlist: list[CandidateOut]  # the picks plus the best runner-ups
    served_before: int


class TopicOut(BaseModel):
    root_id: int
    category: str
    share: float
    watched_seconds: float  # in this feed and earlier ones


class BannedOut(BaseModel):
    root_id: int
    category: str


class RuleOut(BaseModel):
    words: str
    hides: int


class StateOut(BaseModel):
    """What the ranker believes right now."""
    ranker: str
    topics: list[TopicOut]  # strongest first; shares sum to 1
    less: list[str]
    blocked: list[str]
    banned: list[BannedOut]  # `blocked` with ids, so the editor can undo one
    rules: list[RuleOut]
    last_change: str        # measured, e.g. "Liked Food → more Food"


class FeedOut(BaseModel):
    items: list[ItemOut]
    status: StatusOut
    decision: DecisionOut | None  # None once the feed has ended
    state: StateOut
    message: str                  # confirms the feedback button just pressed; "" otherwise


class UserOut(BaseModel):
    user_id: str
    display_name: str
    description: str
    parent_controls: bool


RUNNER_UPS = 7  # runner-ups shown after the picks in "Behind the scenes"


def _decision(d: Decision) -> DecisionOut:
    top = d.ranked[:d.picked + RUNNER_UPS]
    return DecisionOut(
        pool=PoolOut(**vars(d.pool)), served_before=d.served_before,
        shortlist=[CandidateOut(pid=r.video.pid, title=r.video.caption, category=r.video.category,
                                score=round(r.score, 4), reasons=r.reasons, position=i,
                                score_rank=d.score_rank[r.video.pid], picked=i <= d.picked)
                   for i, r in enumerate(top, 1)])


def _status(s: FeedStatus) -> StatusOut:
    return StatusOut(**{k: getattr(s, k) for k in StatusOut.model_fields})


def _user(u: UserProfile) -> UserOut:
    return UserOut(user_id=u.user_id, display_name=u.display_name, description=u.description,
                   parent_controls=bool(u.blocked_labels or u.blocked_categories))


# ---- app -----------------------------------------------------------------------------------
def create_app(catalog: Catalog | None = None, users: dict[str, UserProfile] | None = None,
               clip_dir: Path = config.CLIP_DIR, clip_url: clips.ClipUrl | None = None, source: str = "") -> FastAPI:
    """clip_url: pid -> playable URL (see detoks/clips.py). None = this API streams files from clip_dir.
    source: shown by /health so you can see which catalog and clip source a running server uses."""
    catalog = catalog or Catalog.load()
    users = {**load_dataset_users(), **PERSONAS} if users is None else users
    rankers = make_rankers(catalog)

    app = FastAPI(title="Detoks ranker", version="0.1.0")
    app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_origin_regex=config.CORS_ORIGIN_REGEX,
                       allow_methods=["*"], allow_headers=["*"])

    def session_for(body: DeviceIn) -> Session:
        if body.ranker not in rankers:
            raise HTTPException(400, f"ranker must be one of {sorted(rankers)}")
        if body.user_id not in users:
            raise HTTPException(404, f"unknown user {body.user_id}")
        return build_session(body, users[body.user_id], rankers[body.ranker])

    def state(s: Session, rules: list[str]) -> StateOut:
        prefs = {c: p for c, p in rankers[s.ranker].preferences(s.user, s).items() if c not in s.taste.blocked}
        total = sum(prefs.values()) or 1.0
        name = catalog.category_names
        watched = s.past_seconds + s.seconds_by_category()
        topics = sorted((TopicOut(root_id=c, category=name.get(c, f"Category {c}"), share=round(p / total, 4),
                                  watched_seconds=round(watched[c], 1))
                         for c, p in prefs.items()), key=lambda t: -t.share)
        return StateOut(ranker=s.ranker, topics=topics,
                        less=sorted(name.get(c, str(c)) for c, n in s.taste.less.items() if n > 0),
                        blocked=sorted(name.get(c, str(c)) for c in s.taste.blocked),
                        banned=[BannedOut(root_id=c, category=name.get(c, str(c))) for c in sorted(s.taste.blocked)],
                        rules=[RuleOut(words=w.strip(), hides=len(matching(w, catalog))) for w in rules],
                        last_change=s.last_change)

    def item(r: Ranked, request: Request) -> ItemOut:
        v = r.video
        url = clip_url(v.pid) if clip_url else str(request.url_for("clip", pid=v.pid))
        return ItemOut(pid=v.pid, clip_url=url, title=v.caption, root_id=v.root_id, category=v.category, subtopic=v.subtopic,
                       duration=v.duration, score=round(r.score, 4), reasons=r.reasons, why=r.why,
                       limit_note=r.limit_note, harm=v.harm, flagged=v.flagged)

    @app.get("/health")
    def health() -> dict:
        return {"ok": True, "videos": len(catalog), "classified": sum(bool(v.harm) for v in catalog.videos),
                "source": source}

    @app.get("/rankers")
    def list_rankers() -> list[dict]:
        return [{"name": r.name, "description": r.description} for r in rankers.values()]

    @app.get("/harm-labels")
    def harm_labels() -> dict[str, str]:
        return HARM_LABELS

    @app.get("/personas", response_model=list[UserOut])
    def personas(dataset_users: int = 3) -> list[UserOut]:
        """Scenario personas first, then a few real dataset users with the most logged interactions."""
        out = [_user(u) for u in PERSONAS.values() if u.user_id in users]
        rest = sorted((u for uid, u in users.items() if uid not in PERSONAS), key=lambda u: u.user_id)
        return out + [_user(u) for u in rest[:dataset_users]]

    @app.post("/feed", response_model=FeedOut)
    def feed(body: DeviceIn, request: Request) -> FeedOut:
        s = session_for(body)
        batch = plan(rankers[s.ranker], s, body.n)
        fb, message = body.feedback, ""
        if fb and rankers[s.ranker].steerable and fb.pid in catalog:
            v = catalog.get(fb.pid)
            message = FEEDBACK_MESSAGES[fb.kind].format(cat=v.category, sub=v.subtopic or v.category)
        return FeedOut(items=[item(r, request) for r in batch.items], status=_status(batch.status),
                       decision=_decision(batch.decision) if batch.decision else None, state=state(s, body.steer.rules if rankers[s.ranker].steerable else []), message=message)

    worths = {r.name: worth(r) for r in rankers.values()} if catalog.videos else {}

    @app.get("/signals")
    def signals() -> dict:
        """How far one watch, like, comment or send moves a topic, per ranker and "learn from" setting. Measured."""
        return worths

    @app.get("/rules/matches")
    def rule_matches(words: str) -> dict:
        """How many clips a rule would hide, for the count shown while the viewer types it."""
        return {"words": words.strip(), "hides": len(matching(words[:MAX_WORDS], catalog))}

    @app.post("/recap")
    def recap(body: DeviceIn) -> dict:
        s = session_for(body)
        return {"ranker": s.ranker, "user": s.user.display_name, **session_summary(s, catalog),
                "set": set_summary(rankers[s.ranker], s)}

    @app.get("/clips/{pid}.mp4", name="clip")
    def clip(pid: int) -> FileResponse:
        """Local dev only: streams sample clips from data/raw. Other sources: detoks/clips.py."""
        path = clip_dir / f"{pid}.mp4"
        if pid not in catalog or not path.exists():
            raise HTTPException(404, "clip not found")
        return FileResponse(path, media_type="video/mp4")

    return app


def __getattr__(name: str):
    # Lazy so importing detoks.api (e.g. in tests) doesn't require the processed dataset.
    if name == "app":
        globals()["app"] = create_app(clip_url=clips.from_env(config.CLIP_BASE_URL, config.CLIPS),
                                      source=f"{config.DATA_DIR.name} (clips: {config.CLIPS})")
        return globals()["app"]
    raise AttributeError(name)

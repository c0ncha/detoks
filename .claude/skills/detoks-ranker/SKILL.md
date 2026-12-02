---
name: detoks-ranker
description: How the Detoks recommendation core works (services/ranker, the `detoks` Python package) and the invariants to keep when changing it. Use this whenever a task touches ranking, scoring terms, the Baseline or Detoks rankers, feed policy (finite feed, time caps, break cards), sessions, viewer taste/feedback ("show less", "no videos like this"), "why this" explanations, the FastAPI endpoints, or pytest tests in services/ranker — even if the user just says "the algorithm" or "the feed logic".
---

# Detoks ranker

The `detoks` package (`services/ranker/detoks/`) is shared by the API, the classifier and the simulation. A change here shows up in the app **and** in simulation metrics, because both serve feeds through `feed.next_batch`.

## Map

| File | Holds |
|---|---|
| `catalog.py` | `Video`, `Catalog` (loads `data/processed/`; can be built in memory for tests) |
| `users.py` | `UserProfile` (long-run topic `affinity`, parent controls), scenario `PERSONAS`, dataset users |
| `session.py` | `WatchEvent`, `Session` (events, served pids, derived signals). Rebuilt for every request |
| `device.py` | `DeviceIn`, the profile the viewer's device sends, and `build_session`, which replays it into a `Session` |
| `taste.py` | `Taste`: steering (less, blocked, `mix`), learned weights per ranker, history. The device stores it all |
| `rankers/base.py` | `Ranker` interface, `RankContext`, `Term`, `Ranked`, `FeedPolicy` (`EndlessFeed`, `FiniteDailyFeed`) |
| `rankers/signals.py` | `session_preference` (affinity + session + taste), `mmr_rerank` |
| `rankers/baseline.py`, `rankers/detoks.py` | The two rankers |
| `feed.py` | `plan` (policy → candidates → rank; changes nothing; returns a `Decision`), `next_batch` (plan + mark served; the sim uses it) and `record` (event → session + `ranker.learn`) |
| `rules.py` | Word rules: what text a rule matches (`matching`) |
| `sets.py` | `set_summary`: what the viewer is told after each set |
| `worth.py` | What one action is worth, measured by running the ranker. Never write these numbers into the app by hand |
| `serve.py` (+ `main.py`) | The deployed API: copies the catalog from the private bucket at startup, serves the app under `/api` |
| `metrics.py` | `session_summary`, `entropy` (recap + sim) |
| `api.py` | FastAPI app factory `create_app(catalog, users, clip_dir, clip_url)` |
| `clips.py` | Where clips play from: local route (default), CDN prefix, or signed R2 links (`DETOKS_CLIPS=r2`) |

## The contract

- `rank(user, session, candidates) -> list[Ranked]` orders; `candidates()` decides eligibility (`playable()` drops blocked topics); `policy.status(session)` decides ok / break / ended. Keep these three separate — a feature belongs to exactly one.
- `Ranked.reasons`: term → weighted contribution, and **they sum to `score`**. Diagnostics that aren't part of the sum use a `rerank.` prefix. The app's "Why this" and future ablations rely on this.
- **The API stores nothing.** `POST /feed` and `POST /recap` are pure functions of `DeviceIn`, so any instance can answer and two visitors can't affect each other. Never add server-side viewer state. Clips left out of `shown` can be picked again; that is how edits show on the next swipe. API tests use `tests/device.py` (`Device`) to play the device.
- **Steering affects only rankers with `steerable = True`** (Detoks). `build_session` drops it for the rest, so Baseline stays a feed you can't edit. Describe compare mode as a feed you can steer vs. one you can't.
- **`Taste.hold` ("What I set")**: nothing the viewer does may move the mix. A new signal must check it, as `session_preference`, `_learn`, `passive_fatigue` and `target_mix` do.
- **Harm limits** (`Limit` in `signals.mmr_rerank`, built in `DetoksRanker.__init__`): at most `HARM_CAP_PER_LABEL` clips per harm label and `HARM_CAP_TOTAL` flagged at all in any `HARM_WINDOW` in a row. They outrank the topic cap and the viewer's mix; a clip picked because a flagged one was held back gets `rerank.held.<label>`, and `Ranked.limit_note` turns that into words for Why this. Baseline has none. `recent_pids` must reach back `HARM_WINDOW - 1` clips.
- **Detoks is calibrated**: `target_mix` makes the served mix follow `preferences`, so the strip and the bubbles show what you get. A `mix` set by hand replaces affinity and everything learned before it (`Session.taught_from`), and loosens the topic cap for topics the viewer turned up.
- `Ranker.candidates` excludes clips this ranker showed the viewer in earlier feeds (`Taste.history`), so tests comparing two viewers must give both the same history (see `test_learning.py`'s control).
- `Decision` is what "Behind the scenes" shows; it's computed in `feed.decide` for every ranker, so a new ranker gets it for free. `score_rank` vs `position` is how the app shows a rerank moving clips; keep `rank()` returning the full ranking, not just the top n.
- `preferences(user, session)` is the single source of a ranker's topic beliefs: `rank()` uses it and the `state` in each answer shows it. Don't compute preferences a second way for display.
- `Session.last_change` is a note derived from the *measured* change in `preferences` (in `feed.record`) or from feedback — never a canned message, so the live strip can't claim an effect that didn't happen.
- `Ranked.why`: one plain sentence for the viewer from `Ranker.explain`. Be honest about the objective — Baseline says it predicts watch time. The project's argument depends on the demo not misrepresenting either ranker.
- Rankers are shared across requests and threads: **never store per-request state on `self`**. Put per-call values in `RankContext` (`ctx.pref`, `ctx.extras`).
- Each ranker learns from its own objective via `learn(learned, event)`: Baseline from watch time, Detoks only from deliberate choices (likes, sends, comments), never from passive watching (a test pins this).
- Watch events enter through `feed.record`; only the newest one is measured for `last_change`. (The simulation calls `Session.record` directly and starts a fresh `Taste` each day; its drift model is `SimUser.end_of_day`.)

## Adding things

- **Detoks score term**: `def term(ctx, v) -> float` (roughly −1..1), append `Term(name, weight, term)` in `DetoksRanker.__init__`.
- **Filter**: `def f(user, v) -> bool` in `DetoksRanker.filters`.
- **Session signal**: a property/method on `Session`, not ad-hoc in a ranker.
- **Ranker variant / ablation**: subclass, unique `name`, register in `rankers/__init__.py`; API and sim pick it up.
- **Learning rule**: override `learn()` on the ranker; keep rates as named class/module constants.
- **Endpoint**: inside `create_app`; add a pydantic model; mirror types in `apps/web/lib/api.ts`.

## Gotchas

- `session_preference` normalizes to max = 1. Anything meant to reduce a topic (e.g. `Taste.factor`) must apply **after** normalizing, or it does nothing to a viewer's favorite topic.
- Embeddings are centered then unit-normalized at build time; raw features have cosine ≈ 0.998 and make MMR a no-op.
- The default 78-clip catalog is tiny (`make ranker` uses the 622-clip subset once it's pulled; `/health` shows which); TOPIC_CAP and feed size interact with it. Don't tune weights until a sim result "looks right" — see the detoks-sim skill.

## Tests

`services/ranker/tests/`, synthetic catalog in `conftest.py` (4 topics × 10 videos, no dataset). Test through public seams: the ranker interface, `next_batch`, or the API via `TestClient(create_app(catalog, users))`. Run: `.venv/bin/python -m pytest -q services/ranker`. Write the failing test first (see detoks-quality).

# Contributing: where your feature goes

Branch and commit rules are in [CLAUDE.md](../CLAUDE.md). This page covers how the code fits together and where each kind of change belongs. Using Claude Code? It loads the matching area skill from `.claude/skills/` (see the table in CLAUDE.md). Every change also adds a line to [CHANGELOG.md](../CHANGELOG.md).

## Get running (about 10 minutes)

```bash
make setup     # .venv + Python deps + web deps
cp .env.example .env && make subset-pull   # the 622-clip cloud catalog (paste read-only R2 keys from Nathan into .env)
#   or: make data                          # the 100-clip sample offline (~2 GB download, no keys)
make ranker    # terminal 1: API on http://localhost:8000 (try /docs; /health says which catalog)
make web       # terminal 2: app on http://localhost:3000
make test      # Python tests + typecheck + lint; synthetic catalog, no dataset needed
make e2e       # Playwright: real API + app in a browser on a generated fixture (needs ffmpeg)
```

Requires Python ≥ 3.11, Node ≥ 20.9 and ffmpeg (for e2e fixtures). `make ranker` serves the cloud catalog when `.env` has the R2 keys and you've run `make subset-pull` (clips stream from the bucket through signed links), otherwise the local sample; `make ranker-sample` forces the sample. The rule is `detoks/config.py:choose_catalog`. To use the app from your phone, open `http://<your-laptop-ip>:3000` on the same Wi-Fi; `make ranker` and `make web` both accept LAN connections.

**Write the test first.** See "Tests first" in [CLAUDE.md](../CLAUDE.md). For app behavior, add a spec in `apps/web/e2e/` and import `test`/`expect` from `./fixtures` (each test is a new visitor with an empty profile). The e2e servers run on ports 8100/3100 with their own build dir, so they don't disturb your dev servers. `npx playwright test --ui` (in `apps/web`) is the easiest way to watch and debug a test.

## How a video gets to the screen

```
data/raw  --build_catalog.py-->  data/processed/{catalog.json, embeddings.npy, users.json}
  (cloud: the build-subset workflow writes the same files to the bucket; make subset-pull -> data/processed-subset/)
                                      ^ harm_labels.json  <-- services/classify/classify.py
                                      |
              detoks.catalog.Catalog.load()  (one shared, read-only Catalog)
                                      |
  web Feed --POST /feed------>  build_session(): the device's profile -> Session (user, ranker, events, served)
           (the whole profile)   feed.plan(): ranker.policy.status -> ranker.candidates -> ranker.rank
           <-- items, status (ok | break | ended), decision, state      nothing is stored on the server
                                      |
  sim/simulate.py ------------------->  same feed.next_batch() with simulated users
```

The API calls `feed.plan` and the simulation `feed.next_batch` (plan, then mark as served). Any change you make to a ranker shows up in both the app and the metrics.

## The ranker interface

`services/ranker/detoks/rankers/base.py`

- `rank(user, session, candidates) -> list[Ranked]` decides the order. Each `Ranked` has `score` and `reasons` (term → contribution; the contributions sum to the score). The app's "why?" button shows `reasons`.
- `candidates(user, session)` decides what's eligible. The default is playable clips not yet served this session.
- `policy.status(session)` decides whether the feed continues, shows a break card, or ends.

## Recipes

### Change how Detoks scores videos
`detoks/rankers/detoks.py`. Write `def my_term(ctx: RankContext, v: Video) -> float` (return roughly −1 to 1) and append `Term("my_term", weight, my_term)` to `self.terms`. If it needs something computed once per call, put that in `ctx.extras` inside `rank()`. Add a test in `tests/test_rankers.py`.

### Viewer feedback ("Show less of this", "No videos like this")
Held on the viewer's device (`apps/web/lib/viewer.ts`) and sent as `steer` with every request (`SteerIn` in `detoks/device.py`). Only rankers with `steerable = True` (Detoks) honor it. "Less" scales the topic's normalized preference by `LESS_FACTOR`; "none" removes the topic in `Ranker.playable`; `mix` sets every topic's share by hand. A new kind of steering goes in `SteerIn`, `build_session`, `Steer` in `lib/api.ts`, and `applyFeedback` in `lib/viewer.ts`.

### What the algorithm learns about a viewer
Each ranker's `learn(learned, event)` updates its own topic weights (Baseline: watch time; Detoks: likes, sends and comments only). The device sends earlier feeds' events as `past` and `build_session` replays them. Erasing the profile on the device is a complete reset.

### Show what the ranker is doing
Each `/feed` answer has a `state`: the ranker's current topic shares (from `Ranker.preferences`), feedback, and `last_change` (set in `feed.record` from the measured change, or by feedback).

### Show how a clip was picked ("Behind the scenes")
Each `/feed` answer carries a `decision`: where each catalog clip stood (`Pool`: hidden, watched, filtered, considered), the picks plus the best runner-ups with their scores, final position and raw-score rank. It comes from `feed.decide`; to show more, add a field to `Decision` (`feed.py`) and `DecisionOut` (`api.py`), mirror it in `lib/api.ts`, and render it in `components/BehindTheScenes.tsx`.

### Explain a pick to the viewer
Each ranker's `explain(ctx, ranked)` returns one plain sentence, sent to the app as `why`. Keep it honest about the objective (Baseline says it predicts watch time).

### Filter videos out completely (e.g., more parent controls)
Same file: write `def my_filter(user, v) -> bool` (True = keep) and append it to `self.filters`. Per-user settings belong on `UserProfile` (`detoks/users.py`).

### Change diversity or topic caps
`MMR_LAMBDA`, `TOPIC_CAP`, `CAP_WINDOW`, `CALIBRATION` and `target_mix` on `DetoksRanker`; the algorithm is `mmr_rerank` in `detoks/rankers/signals.py`.

### Change feed length, time limits or break cards
`FiniteDailyFeed` in `base.py`. User-set values travel in `DeviceIn` (`detoks/device.py`) and become `SessionSettings`.

### Add a session signal (e.g., "late-night viewing")
Add a property or method to `Session` in `detoks/session.py`. That keeps it in one place for every ranker and metric. If it needs new client data, add the field to `WatchEvent`, `EventIn` in `device.py`, and `WatchEventIn` in `apps/web/lib/api.ts`.

### Add a harm label or a real classifier
Labels live in `detoks/harm.py`. Classifiers subclass `HarmClassifier` in `services/classify/classify.py` and register in `CLASSIFIERS`. Then run `python services/classify/classify.py --classifier <name>`. The keyword classifier is a placeholder; don't report its output as a result.

### Add a ranker variant or ablation (e.g., "Detoks without MMR")
Subclass `Ranker` (or `DetoksRanker`), give it a unique `name`, and register it in `detoks/rankers/__init__.py`. The API and the simulation pick it up automatically. The web app's `RankerName` type lists the names it shows.

### Add a metric
Add it to `session_summary` in `detoks/metrics.py` (the in-app recap gets it too), then to the row in `sim/simulate.py`. See [sim/README.md](../sim/README.md).

### Add a screen or card to the app
Start with a Playwright spec in `apps/web/e2e/` that describes what the viewer sees and does.
New routes go in `apps/web/app/<route>/`. A page that reads the URL is a server `page.tsx` that wraps a client component in `<Suspense>` (see `app/feed/`). New in-feed card types (e.g., a challenge prompt) go in the `Row` union in `components/Feed.tsx`. Next 16 differs from older versions, so check `apps/web/node_modules/next/dist/docs/` first.

### Add an API endpoint
Inside `create_app()` in `detoks/api.py`. Add a test in `tests/test_api.py` that uses the `catalog` fixture.

## Things that are deliberately simple for now

| Simplification | Where | Replace when |
|---|---|---|
| A viewer's profile lives only in one browser | `apps/web/lib/viewer.ts` | Profiles need to follow people between devices |
| One session = one "day" | `FiniteDailyFeed` | Multi-day use in the app matters |
| Catalog = the 622-clip subset after `make subset-pull` (with keys), else 78 sample clips | `data/build_catalog.py --pool subset` | Grow the subset (`data/select_subset.py --per-topic`); the sim should use the full pool, since it needs no clips |
| Clips: local sample served by the API, or signed links to the R2 bucket (`DETOKS_CLIPS=r2`) | `detoks/clips.py` | Deploying: same `r2` mode with server-side keys |
| Keyword harm classifier | `services/classify` | The classifier approach is decided |
| Personas' affinities are hand-set | `detoks/users.py` | Never, but document them in the writeup |

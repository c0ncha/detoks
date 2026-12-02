# Detoks Project Plan

Status: **draft**, with a working local proof of concept (2026-11-24). The open decisions at the bottom block dates and some stack choices. To find where a feature goes, see [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## Goal

Build a working web app (mobile and desktop) on a real short-form video dataset. It runs two recommenders side by side, and the demo shows how they differ in behavior and outcomes. Every Detoks feature maps to a harm from our CT3 work (see [docs/background.md](docs/background.md)).

## Dataset

[tsinghua-fib-lab/ShortVideo_dataset](https://github.com/tsinghua-fib-lab/ShortVideo_dataset) (WWW 2025, [paper](https://arxiv.org/pdf/2502.05922)). We use a subset.

What it gives us:
- **Raw videos** (`raw_file/<video_id>.mp4`): real playback in the app.
- **Interaction logs** (`interaciton_filtered.csv`, misspelled upstream): `watch_time`, `cvm_like`, `comment`, `follow`, `collect`, `forward` (share), `effective_view`, `hate`, with timestamps. Baseline trains on `watch_time`. Detoks can use `forward`/`comment` as social signals and `hate` as negative feedback. The simulation replays real user behavior.
- **Video attributes**: 3-level categories (`category_cn_en.csv`), duration, author, tags, title. Categories drive the diversity reranking and the echo-chamber metric (topic entropy).
- **English text** (`title_en/`, `asr_en/`): input for the harm classifier.
- **Precomputed visual features** (`video_feature_total/<video_id>.npy`): video embeddings, so we don't run our own encoder.
- **User attributes** (age, gender, city tier): could seed the demo personas, e.g., a young user for Katie's kids.

Sizes on the Tsinghua server (measured 2026-11-20):

| Item | Files | Size |
|---|---|---|
| `raw_file/` (all clips) | 153,561 | **3.3 TB** (~21.6 MB per clip) |
| `sample_raw_file/` (+ matching `sample_*` features and text) | 100 | 1.6 GB |
| `video_feature_total/` | 153,561 | 1.3 GB |
| `interaction_sampled.csv` | 1 | 153 MB |
| `categories_cn_en.csv` | 1 | 31 KB |
| `title_en/title_en/`, `asr_en/` | 153k each | small `.txt` files |

Notes:
- Download credentials are in the upstream README. Start with the `sample_*` folders on the Tsinghua server.
- The large-file server allows **3 concurrent connections**, so a full download is slow. Subset by user and video IDs first.
- **No license is published.** The repo is public, so we never commit or rehost clips publicly. Host the subset in private storage and serve it only to the demo.
- The content comes from a Chinese platform. English titles and ASR exist, but on-screen text and audio are mostly Chinese, so the classifier should rely on English text and visual features rather than raw audio.

## The two recommenders

Both share one interface: `rank(user, session_state, candidates) -> ordered list`.

| | Baseline | Detoks |
|---|---|---|
| Objective | Maximize predicted watch time | Relevance, plus diversity and quality, minus a harm penalty |
| Feed length | Endless | Finite daily set ("best N today"), then a recap |
| Session signal | Watch time is the only reward | Watching passively for a long time counts against more of the same; shares and comments count for |
| Diversity | None (pure exploitation) | Reranked for diversity (MMR) over video embeddings, with a cap on any one topic per session |
| Harm handling | None | The classifier score lowers the rank of, or filters out, flagged videos |
| Time limits | None | The user sets a daily cap; break cards appear at the cap |

## Features → harms → scenarios

| Feature | Harm addressed | Scenario |
|---|---|---|
| Diversity reranking and topic caps | Echo chambers | Bob |
| Finite daily feed, user-set caps, break cards | Addictive variable reward loops | Bob |
| Harm classification layer (body image, dangerous activities, etc.) | Harmful content exposure | Bob, Katie |
| Parent profile with content filters and suggested real-world activities | Lack of real-world connection | Katie |
| Share to a friend group, turn a video into a challenge, schedule it together | Lack of real-world connection | George |

## Live demo (2026-11-30)

The goal: anyone can open the app, choose or design an algorithm, and see their changes in the feed within a couple of swipes. People use their own phones; a laptop also shows the side by side. **This section replaces the older Architecture, Demo and Milestones sections where they disagree.** The unchecked boxes are proposals still open to change.

### Flow

1. **Landing: "Choose your algorithm."** A short intro, then the choices. One tap goes straight to the feed; no setup screen.
   - **Typical feed**: the Baseline, watch time only. It can't be edited.
   - **Kid's feed** (Katie), **Break the loop** (Bob), **Do it together** (George).
   - **Design your own**: a private profile that starts with an even topic mix.
   - On laptops: **See them side by side.**
2. **Feed.** The strip at the top shows your topics and watch time, and updates as you watch. The explanation of a pick appears only when you press the **i**.
3. **Edit** (pencil at top left, beside the progress line) opens **Your algorithm**:
   - **Bubbles**, one per topic. The outline is how much you want; the fill is how much you've watched. Grow, shrink or ban a topic by playing with its bubble. Every gesture also has a button for keyboard and screen-reader users.
   - **Sliders**: variety ("stick to what I like" ↔ "surprise me") and what it learns from ("what I watch" ↔ "what I like, send and comment on").
   - **Rules**: words or phrases to keep out. Each rule shows how many clips it hides as you type.
   - **Up next**: the next five clips, which reshuffle as you edit.
   - **Banned topics** and **Reset**.
4. **Likes, sends and comments** all teach Detoks. Comments are private to the viewer, with no public threads or counts.

### Acceptance criteria

- An edit changes the next clip. A like, comment or watch changes the feed within two swipes.
- Turning a topic up puts it in at least 2 of the next 5 clips. A banned topic or a matching keyword never appears again.
- Two visitors never affect each other.
- Each slider visibly changes Up next.
- In side by side, one swipe moves both feeds from the same starting profile.

### What blocked this before PR 1 (measured 2026-11-30 on the 622 clips, with scripted viewers)

- Batches of 5 delay a change by 3–7 swipes.
- Liking every clip of a topic in the first five cards did not raise that topic's count in the next ten, for either ranker, in any case tried. On Detoks, the limit of 3 clips per topic per session hides it.
- Learned taste is stored per persona on the server, so visitors would share it.
- Transcripts are a weak base for captions and keyword rules: 159 of 622 have fewer than 8 words, and at least 50 are speech-to-text junk such as "Hello, I'm a helpful human assistant!", which the app shows as a caption.

### Decisions

- [x] Phones and a laptop demo; harm detection is nice to have (Nathan).
- [x] **Never use the GCP education billing account** (Nathan).
- [x] **Keep each viewer's algorithm on their device** (Nathan). The browser holds the profile and recent session and sends them with each request, so the API stores nothing. Visitors are isolated with no database, and the viewer owns a profile they can take with them (docs/background.md: users return to harmful platforms partly because their data can't move). Considered: server sessions on one always-on instance. Trade-off: a profile doesn't follow you between devices.
- [x] **Host both apps on Vercel, without GCP** (Nathan). Live at https://detoks.vercel.app since 2026-11-30. Considered: Cloud Run, which needs a non-education billing account.
- [x] **Public, with no passcode** (Nathan, 2026-11-30). The dataset has no license, so the bucket stays private, clip links expire after 6 hours, the site asks search engines not to index it, and the dataset's user profiles are not deployed. Revisit before sharing it widely or after the class ends.
- [x] **"What I set"** (Nathan, 2026-11-30): a learning mode in which nothing the viewer does moves their mix. Under "What I like and send", watching counts for nothing.
- [x] **Label the 622 clips with an LLM from their text** (Nathan): title, tags and transcript → English caption, subtopic, keywords, harm labels, and whether friends could do it together. Derived labels stay in private storage, not this repo.
- [x] **Replace the per-session topic limit** with at most 2 of any 5 clips in a row, loosened for topics the viewer turned up.
- [x] **Calibrate Detoks** (2026-11-30): the served mix follows the believed mix, so the strip and bubbles show what you get. Without it, a topic set to 85% got 2 of 5 clips. Autopilot watching halves a topic's share at most, unless the viewer set the mix by hand.
- [x] **Skips stay neutral** (Nathan, 2026-11-30): skipping a clip does not count against its topic, on either feed.
- [x] **The typical feed explores** (2026-11-30): one clip in five tests a topic it has shown least. Without it the longest-clip topic filled a new viewer's whole feed whatever they did, which isn't a fair stand-in for a real app.
- [x] **Damp a single action** (2026-11-30): this session's watching and likes are weighed against a small prior (`PRIOR_SECONDS`, `PRIOR_ACTIONS`), for both rankers. Before, one clip counted as 100% of the session, which made Baseline collapse onto a topic after one view and would have made the bubbles lurch. Simulation numbers from before this change are not comparable.
- [x] **Harm limits: a few, never a flood** (Nathan, 2026-12-02). Detoks shows at most 1 clip flagged for any one harm label, and 2 flagged in total, in any 10 clips in a row, however much the viewer watches or likes them; the typical feed has no limit. Flagged clips are limited rather than banned: banning would be censorship of whole subjects and the labels are unaudited, while a cap still stops interest from turning into a flood (docs/background.md, harm 4). The limit is stricter than the topic cap and than the viewer's own mix, and the Why this sheet says when it acted. A new label, `demeaning` (mocks or stereotypes a group), covers clips none of the five earlier labels caught; its scores come from reading every clip's text and looking at two frames of each, since the clearest case has no usable text. Considered: a heavier score penalty only, which lowers a clip's rank but can't bound how many get through when a viewer's taste pulls them up.
- [x] **Everything in Your algorithm (bubbles, sliders, rules, bans) affects Detoks only** (Nathan). The typical feed is what TikTok would show you, and it has no such controls. This replaces the earlier rule that both rankers honor viewer feedback, so describe the side by side as *a feed you can steer vs. one you can't*, not as objectives alone.

### Build order

| PR | Work | Depends on |
|---|---|---|
| 1 ✅ | Viewer state on the device, which also gives instant re-rank: the app sends only the clips you've reached, so the rest are picked again. New topic limit | |
| 2 ✅ | Landing page and algorithm presets | 1 |
| 3 ✅ | Deploy (public, no passcode) | 2 |
| 4 ◐ | Clip labels: captions, subtopics, keywords, harms. Made and used locally; still to push to the R2 bucket so other machines get them | |
| 5 ✅ | Your algorithm: bubbles, sliders, rules, Up next, ban, reset | 1, 2 (rules are better after 4) |
| 6 ✅ | Comments, strip with watch time, explanations only behind **i** | 2 |
| 6b ✅ | Sets of 20 with an honest summary and questions, block one subtopic, "What your taps are worth" | 5 |
| 7 | Linked side by side | 1, 2 |
| 8 | Visual design pass with Nathan, phone testing, rehearsal | all |

After the baseline works and looks good (Nathan, 2026-11-30):

- **Share a challenge with a friend**, offered only on clips that suit it (several people, a dance challenge). The `do_together` clip label is the first attempt at finding those.
- **Your boundaries**: daily time, and how long until a required break. Proposed rules: the viewer sets them; tightening applies at once and loosening applies tomorrow; a limit lands between clips, never mid-clip; the break's length is chosen up front, and the screen says when it ends. This departs from docs/design.md ("swipe to keep watching"), because the viewer chose the limit in advance.
- **Accountability partner**: loosening a limit needs a code from a friend or loved one who has the app. Proposed rules: the two phones pair by QR code and share a secret, so the partner's app can show a short-lived code with no server; the partner can approve a change but never sees what you watch and can't set your limits; you can remove a partner after a one-day wait, so nobody is locked in. Limit of a web demo: clearing browser data clears the boundary.

Also open, from our conversations:

- **Deeper categories**: a vision pass over the clips to check the text-only labels, find clips with several people or a dance challenge, and bubbles you can open into subtopics.
- **Rules that understand meaning**: "diet" should also find "weight loss" and "slimming". Today rules match words only.
- **Harm controls**: the labels now carry harm scores and Detoks limits flagged clips to 1 in 10 per label; "keep out body-image content" entirely could be a switch.
- **Kid's feed for parents**: show and edit the rules, which are fixed in code today.
- **Scripted demo mode**: hide weak clips (text-only, black frames, George's exercise diagram) and reset between visitors.
- **Where the profile goes next**: export your algorithm as a file and load it on another device.
- **Results for the writeup**: re-run the simulation on the new rankers and compare at equal length.

Cut for now: Postgres, the parent settings screen, the simulation dashboard. What a real platform could do beyond this is in [docs/at-scale.md](docs/at-scale.md).

## Architecture (proposed)

```
Next.js PWA (mobile + desktop)
  ├─ swipe feed, compare mode, parent profile, friends and challenges
  │
  ├──> Ranking service (Python / FastAPI)
  │      ├─ baseline ranker
  │      ├─ detoks ranker
  │      └─ session state, updated on every watch or swipe event
  │
  ├──> Postgres + pgvector (Supabase): users, videos, embeddings, harm labels, events, social
  │
  └──> Object storage + CDN: video subset (~2–5k clips)

Classifier: runs ahead of time over the subset, plus a live path when a video is uploaded
Hosting: Vercel (web) + Cloud Run or Fly (ranker)
```

"Real-time" means each interaction event updates session state, and the next batch is reranked using it. No streaming infrastructure is needed at this scale.

## Demo

1. **Live side-by-side**: the same starting profile running on Baseline and Detoks at once.
2. **Simulation dashboard**: simulated users built from dataset interactions run through both rankers over many sessions. Metrics:
   - minutes watched
   - topic entropy over time (echo-chamber drift)
   - how often harmful content is shown
   - relevance given up for diversity

   **Label this clearly as simulation, not a well-being study.**
3. **Scenario walkthroughs**: Bob, Katie, George.

## Proof-of-concept decisions (2026-11-24)

The skeleton runs locally end to end: sample clips → catalog → both rankers → swipe feed and compare mode → events → recap, plus the simulation. Decisions made to get there:

- **Local-first, no cloud yet.** The catalog is files in `data/processed/` (`catalog.json`, `embeddings.npy`, `users.json`, `harm_labels.json`), and sessions live in memory behind `SessionStore`. Postgres + pgvector stays the plan for deployment. Deferring it keeps setup to `make setup && make data` while the cloud budget is open, and the swap is contained (`Catalog.load`, `SessionStore`).
- **One core Python package (`detoks`, in `services/ranker/`)** shared by the API, the classifier and the simulation, so the app and the metrics run the same ranking code (`feed.next_batch`).
- **Ranker = ranking + feed policy.** `rank()` orders candidates; a separate `FeedPolicy` decides ok / break / ended. Detoks is a pipeline of filters → weighted score terms → rerank (MMR + topic cap), so most features are one function appended to a list. Every ranked item carries per-term `reasons` for the "why?" UI and for ablations.
- **Baseline** maximizes predicted watch seconds, and this session's watch time reinforces preference. **Detoks** reinforces on likes, shares and comments, penalizes passive streaks and harm, and diversifies.
- **Visual embeddings are mean-pooled, then centered** before normalizing. Raw features have pairwise cosine ~0.998, which made MMR a no-op.
- **One session stands in for one day** in the finite feed.
- **The harm classifier is a keyword placeholder** behind a `HarmClassifier` interface, until the classifier decision below is made.
- **The first simulation run does not yet show a diversity gain for Detoks.** See [sim/README.md](sim/README.md) for the numbers and likely causes. Fix the measurement before using any results.

## Milestones

Dates are to be set once the deadline is confirmed.

| # | Milestone | Done when |
|---|---|---|
| 0 | Setup and data | Tiny sample explored, subset selected, metadata and embeddings loaded into Postgres, clips in storage |
| 1 | Feed and Baseline | The swipe feed plays real clips; Baseline ranks them; events are logged |
| 2 | Detoks ranker and classifier | Harm labels on every clip; Detoks ranker live; compare mode works |
| 3 | Features | Caps and break cards, finite feed and recap, parent profile, friends and challenges |
| 4 | Simulation and dashboard | Both rankers evaluated on simulated users; dashboard shows the metrics |
| 5 | Demo polish | Deployed, scripted walkthrough rehearsed |

Progress (2026-11-24), on the 78-clip sample: **M1** done locally (events are in memory, not Postgres). **M2** partial: the Detoks ranker and compare mode work, but the classifier is a placeholder. **M3** partial: caps, break cards, finite feed, recap and parent-control filters work; there's no parent settings UI and no friends or challenges yet. **M4** partial: the simulation harness exists, but there's no dashboard and the metrics need fixing. **M0** remaining: select the subset, set up Postgres and storage. (2026-11-25: subset selected and the storage pipeline built; it runs once the R2 bucket and secrets exist.)

## Repo layout

```
apps/web/          Next.js 16 frontend: feed, compare, picker
services/ranker/   `detoks` package: catalog, sessions, both rankers, metrics, FastAPI app, tests
services/classify/ harm classification (batch CLI; upload path later)
sim/               offline simulation and metrics
data/              download + catalog build scripts, category label map (no raw data committed)
infra/             deployment config (not yet)
docs/              background, contributing guide, data notes
```

## Open decisions

- [x] **Dataset**: tsinghua-fib-lab ShortVideo_dataset (see above)
- [x] **Subset size** (2026-11-25): 622 clips to start: ≤60 s, ≥5 logged views, the 50 most-watched in each of 13 topics chosen for the personas and harms (`data/select_subset.py` → `data/subset.csv`). Fewer, fuller topics make the two rankers visibly diverge; the 78-clip sample spread over 24 topics did not. Grow it by raising `--per-topic`: the whole ≤60 s pool (3,761 clips, ~9 GB) still fits R2's free tier.
- [x] **Clip storage** (2026-11-25): a private Cloudflare R2 bucket (free up to 10 GB; downloads are free), filled by a GitHub Actions job (`build-subset`) so nothing large is downloaded to a laptop. The API hands the app signed links that expire. Measured: ~3.4 MB/s per connection from the dataset server, ~4 MB per clip, so ~25 min for the 622.
- [ ] **English titles for the subset**: upstream's full `title_en/` folder holds the ASR transcript, not titles (only the 100-clip sample has real English titles). The builder drops those; the real titles are Chinese (`title_cn`). Options: machine-translate titles in the build job (free, e.g. an open zh→en model), or caption with the first line of the English transcript.
- [ ] **Deadline and deliverables**: live demo, paper, presentation? Rubric?
- [ ] **Team roles and language comfort** (Python / TypeScript)
- [ ] **Cloud budget**: student credits, or free tiers only
- [ ] **Classifier approach**: zero-shot CLIP on frames, an LLM on captions and thumbnails, or both
- [ ] **Simulation metrics**: compare topic entropy at equal session length, and decide how Baseline should predict watch time (raw seconds is dominated by clip duration)
- [ ] **When to move to Postgres**: needed for persistent history and for deployment; not needed for local development

## Notes

- This repo is **public**. Never commit API keys, `.env` files or raw dataset files. Check the dataset license before redistributing any clips.

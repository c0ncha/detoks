# Changelog

Notable changes for teammates, newest first. Add a line under **Unreleased** with every change (see the `detoks-quality` skill). Group lines under Added, Changed, Fixed or Docs.

## Unreleased

### Added
- **Harm limits ("a few, never a flood")**: Detoks shows at most 1 clip flagged for any one harm label, and 2 flagged at all, in any 10 clips in a row, however much the viewer watches or likes them. Flagged clips are limited, not banned; the typical feed has no limit. `Limit` in `mmr_rerank`; `HARM_WINDOW`, `HARM_CAP_PER_LABEL`, `HARM_CAP_TOTAL` on `DetoksRanker`. Each item carries a `limit_note` for Why this.
- Harm label `demeaning`: content that mocks or stereotypes a group of people. None of the five earlier labels caught it.
- Why this says when the harm limit acted: on a flagged clip, "Labeled body image. Detoks keeps these to 1 in 10 clips, however much you watch them."; on a clip picked instead of a held-back one, "Held back: a clip labeled … ranked higher, but you've had 1 of those in your last 10." (`limit_note` in the API).
- `demeaning` scores in the 622 clip labels (private, not in the repo): every clip's text read once, and two frames of every clip looked at, because the clearest case (a fail compilation of mostly Black people, captioned "foreigners sure know how to have fun") has no usable text. 3 clips flagged, 6 more scored below the threshold. One person's judgment, unaudited.
- **Learn from: What I set.** The bubbles alone decide the mix; likes, comments and watching move nothing. The setting is now four buttons, here and on the homepage.
- Deployed at https://detoks.vercel.app: both services in one Vercel project (`vercel.json`), the API under `/api` (`detoks/serve.py`). Deploy with `vercel deploy --prod` from `main`.
- After every 20 clips Detoks stops on a set card: time and topics, how well the set matched and how the next compares, three skippable questions (how you feel, which clip you just watched, whether to try another topic), then Take a break or Next 20. The typical feed stays endless.
- Comments: private notes kept on the device. The feed learns that you commented, never what you wrote.
- "Not for me" has real buttons and can block just one subtopic. A note says what richer labels would allow.
- Homepage: Make it yours / Or start from someone / What you're used to (the typical feed, with TikTok and Instagram marks), how it works, and "What your taps are worth" with numbers measured from the rankers.
- The editor is a labeled Edit button, and shows how many clips you've seen.
- Sets: Detoks ends every 20 clips and continues only when asked (`sets_done`). `POST /recap` describes the set just finished, how well it and the next one fit by the same score, a recall question, and a topic to try (`detoks/sets.py`).
- Blocking one subtopic (`blocked_subtopics`), e.g. Latin & ballroom without the rest of Dance, using the clip labels.
- `GET /signals`: what one watch, like, comment or send is worth to each ranker, measured by running it (`detoks/worth.py`). Within a feed Detoks now weighs sends over comments over likes; they used to count the same.
- **Choose your algorithm**: a new first screen with five personalities to tap (Design your own, Typical feed, Bob, Katie's kid, George). Each plays a clip from its own feed and opens straight into scrolling. It replaces the form-style picker and the "Still to build" list. The picker's daily limit field is gone for now; `?cap=` still works.
- **Your algorithm**: the pencil beside the progress line opens an editor with draggable topic bubbles (resize, ban), variety and learn-from sliders, word rules that count what they hide as you type, an Up next row that reshuffles live, banned topics and Reset. The typical feed's pencil is locked and says why.
- The strip shows time watched. "Behind the scenes" is laptop-only, so on phones explanations appear only behind the i.
- Engine for **Your algorithm** (Detoks only): variety and "learn from" sliders, word rules (`detoks/rules.py`, `GET /rules/matches`), a "You" starting point with every topic equal, time watched per topic in `state`, and "You turned up Food." in Why this.
- Clip labels: when `clip_labels.json` is present the catalog uses its English captions, subtopics, keywords, harms and `do_together` score. They are unaudited LLM labels made from each clip's text, never the video, and are not a classifier result.
- The typical feed (Baseline) tries a topic it has shown you least one clip in five, and says so ("Testing whether you'll watch Cars."). Without it a new viewer saw one topic forever. Skips stay neutral.
- `make ranker` connects to the cloud bucket on its own: with R2 keys in `.env` and `make subset-pull` done, it serves the 622-clip catalog and streams clips through signed links; otherwise the local sample (`detoks/config.py:choose_catalog`). `make ranker-sample` forces the sample, and `/health` reports which catalog is in use. The API reads `.env` (shell variables win).
- English captions for clips without an English title: the opening sentence of the English speech transcript (`Video.caption`, at most 80 characters). Upstream's full set has only Chinese titles.
- No repeats across feeds: each ranker remembers what it showed each viewer (`Taste.history`), so a new feed starts with clips they haven't seen. Once they've seen everything, the half they saw longest ago comes back. "Reset what it learned" clears it too. A Refresh button in the feed header starts a new feed.
- "Behind the scenes" toggle on the feed. A panel beside the phone (a full-screen sheet on phones) shows how the clip on screen was picked: its place among all candidates, its batch, the shortlist with runner-ups, and where variety reordered it. A live "If it picked now" list updates after every action. API: each `/next` batch now carries a `decision`, and there's a new `GET /sessions/{id}/preview`.
- Home page "Still to build" checklist, kept in `apps/web/lib/roadmap.ts`.
- A 622-clip subset, fetched in the cloud instead of on a laptop. `data/select_subset.py` picks the 50 most-watched short clips in each of 13 topics (`data/subset.csv`). The manual `build-subset` GitHub Actions workflow copies them into a private Cloudflare R2 bucket and builds their catalog there. Run locally with `make subset-pull` then `make ranker-subset`; clips stream through signed links (`detoks/clips.py`). Waiting on the R2 bucket and repo secrets; see `.env.example`.
- Live "Your feed" strip over the feed: a finding sentence ("Mostly Gaming, then Celebrity"), the last change ("Liked Food → more Food"), and a stacked strip of topic shares that animates as they move. Tap it to open the full panel (shares, "showing less", hidden topics, and a reset). Works on both rankers, so compare mode shows how each one reacts. Mute moved into the rail.
- "Not for me" rail button: "Show less of this" / "No videos like this", confirmed in place with Undo. Blocking a topic also drops already-loaded cards of it.
- Each clip shows a topic chip, and Why this leads with the plain-language reason; the score breakdown sits below it.
- `GET /sessions/{id}/state`: the ranker's live topic shares, feedback, and a note on the last change (e.g. "Liked Food → more Food"), measured from the actual change. `lib/api.ts` has matching types and calls (`state`, `feedback`, `resetTaste`).
- The algorithm learns each viewer's taste across sessions, in `Taste.learned` via each ranker's `learn()`. Baseline learns from watch time; Detoks learns only from likes, sends and comments, never from passive watching. `DELETE /users/{id}/taste` resets it.
- Viewer feedback: `POST /sessions/{id}/feedback` with `less`, `none` and their undos. Stored per viewer (`detoks/taste.py`) across sessions and honored by both rankers.
- Each recommended video has a plain-language `why` sentence (e.g. "Gaming is one of your interests."). Baseline states that it predicts watch time.
- Area skills in `.claude/skills/` (`detoks-ranker`, `detoks-web`, `detoks-sim`, `detoks-data`, `detoks-quality`), so a session loads only the docs for its area.

### Changed
- Watching no longer moves the mix at all when Detoks learns from "What I like and send" (it used to count a little, so a mix set by hand drifted). Simulation numbers shift again.
- Topics you set by hand stay where you put them when you set another; the ones you didn't set make room. A Set button ends an edit.
- The note above the strip appears only when something really changed, and the last real change stays up.
- Resizing or dragging a bubble no longer moves the others. They hold still until you click off it, then make room with an animation. Up next still updates as you drag.
- Banned topics stay in sight on an orange shelf under the bubbles: drop a bubble there to ban it, tap it to bring it back.
- **The viewer's profile lives on their device and the API stores nothing.** `POST /feed` and `POST /recap` take the whole profile and replace every `/sessions` and `/users` endpoint. Visitors who pick the same persona no longer affect each other.
- **Edits show on the next swipe.** After each like, send or edit the app re-picks everything past the clip on screen; after watching or skipping, everything past the next clip. Likes count when tapped, not when you swipe away.
- Detoks serves the topic mix it shows (calibration), and its topic limit is 2 of any 5 in a row instead of 3 per session. One like or one clip no longer swings either ranker's profile on its own.
- Feedback ("Not for me") steers Detoks only; the typical feed no longer offers it.
- e2e tests run in parallel again (each is a fresh visitor): about 16 s instead of 35 s.
- e2e tests start with fresh viewers (`e2e/fixtures.ts` resets each persona's taste) and run one at a time. Viewer state now persists across sessions, so tests depended on which ran before them, and the skip fix's ranking changes exposed it. The suite takes about 35 s instead of 14 s.
- The team phase starts: the bootstrap note is gone from CLAUDE.md, so changes land through pull requests. README rewritten for teammates (what works, two ways to run it, how to contribute).
- `make ranker-subset` is replaced by the automatic choice above; `fetch_subset.py pull --overwrite` (used by `make subset-pull`) refreshes the catalog after the cloud job rebuilds it.
- Product direction (docs/design.md, CLAUDE.md): TikTok, with a healthier algorithm. The breathing break card and intention prompt were dropped from the plan and the home checklist.
- Learning tests use a control viewer with the same viewing history, and measure Detoks by position (its 3-per-topic cap hides learning in counts).
- The `build-subset` workflow's limit takes `all`; a blank limit became the default of 20.
- e2e `swipeToNext` scrolls over the playing card, so it works with the phone column centred on wide screens.
- `build_catalog.py` takes `--pool sample|subset`; the sample output is byte-identical to before. `make test` and CI also run `data/tests/`.
- Editorial redesign pass, following the human-made references in `docs/design.md`:
  - Why this leads with the reason and shows diverging bars, labelled at the ends, with zero-effect factors collapsed.
  - The home viewer picker is a ruled list with serif names.
- CLAUDE.md is now a short router to the area skills. Data rules moved to `detoks-data` and the tests-first details to `detoks-quality`.

### Fixed
- Bubbles could keep drifting while you held one: the animation was scheduled inside a React state updater, which runs twice in development and left a second animation running. They also settle in about a second instead of three and a half.
- A resized bubble jumped back to its old size when you went straight to another, and could grow past the canvas over the text above.
- Liking or commenting on your top topic read "no change" in the strip, because the note compared a score already at its maximum. It now compares the topic's share.
- A skip counted as a vote for its topic: the second or so before swiping away went into the ranker's watch-time share, so one skip could take a topic from 25% to 70% of Baseline's feed, and the strip read "Skipped Food → more Food". Skipped clips (under 20% watched) now add nothing to preferences or to Baseline's learning, while still counting as time spent. Simulation numbers will shift.
- CI's typecheck failed on a fresh clone (`Cannot find name 'LayoutProps'`): Next generates those types only during dev or build. `npm run typecheck` runs `next typegen` first; CI, `make test` and the quality skill use it.

### Docs
- The live demo plan (PLAN.md, "Live demo"): choose or design your algorithm, edit it with topic bubbles and rules, see it change within two swipes. `docs/at-scale.md` describes what a platform that processes every upload could do.
- This changelog.
- Pending: the area skills haven't been tested with skill-creator's evaluation loop yet. That loop needs a person to review the results.

## 2026-11-24: proof of concept, e2e tests, design step 1

### Added
- Data pipeline: `data/build_catalog.py` → `data/processed/` (catalog, centered embeddings, user profiles), plus cleaned category labels.
- `detoks` core package: catalog, sessions, the Baseline (watch time, endless) and Detoks (filters → score terms → MMR + topic cap; finite feed, time cap, break cards) rankers, metrics, and a FastAPI API.
- Harm classifier interface with a keyword **placeholder**.
- Simulation harness (`sim/`). Its first run does **not** yet show a diversity gain; causes are listed in `sim/README.md`.
- Next.js app: persona picker, swipe feed, compare mode, break and recap cards.
- Playwright e2e on a generated fixture dataset (`make e2e`), running in CI.
- Design step 1: horizon progress ("Today's N"), a rail with Like / Send to a friend / Why this, double-tap to like, full-bleed video, and design tokens with Fraunces and Inter.

### Fixed
- The app now works when opened from another device on the LAN: Next allowed dev origins, the ranker URL comes from the page's host, and the ranker binds to 0.0.0.0 with private-network CORS.
- The recap now includes every watched clip. It used to be fetched before the last watch events were sent.
- MMR was a no-op because the raw embeddings were nearly identical; they are now centered.

### Docs
- PLAN.md POC decisions, `docs/CONTRIBUTING.md`, `docs/design.md`, `sim/README.md`.

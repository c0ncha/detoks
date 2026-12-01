---
name: detoks-web
description: How the Detoks Next.js app (apps/web) is built and how to change it safely — Next 16 App Router quirks, the feed/VideoCard/Feed architecture, the API client, design tokens and the "feed with a sunset" design language, and Playwright e2e tests. Use this whenever a task touches anything a user sees or taps: pages, components, styling, the swipe feed, break or recap cards, the "Why this" sheet, compare mode, LAN/phone access, or apps/web/e2e tests — even for "small UI tweaks".
---

# Detoks web

Next.js **16** (App Router, Tailwind 4, React 19). It differs from older Next versions: before using an unfamiliar API, read the matching page in `apps/web/node_modules/next/dist/docs/`.

## Map

| File | Holds |
|---|---|
| `lib/api.ts` | Typed client. **Mirror** pydantic models in `services/ranker/detoks/api.py` when either changes. `rankerUrl()` uses the page's host so phones on the LAN work |
| `lib/viewer.ts` | The viewer's profile in localStorage: steering, plus one event log and history per ranker. Mirrors `DeviceIn` in `services/ranker/detoks/device.py` |
| `components/Feed.tsx` | One feed for one ranker: rows (`video` / `break` / `end`), progress, the event log. `replan(0\|1)` asks the API again and replaces every card the viewer hasn't reached; call it after anything that can change the ranking. New in-feed card types go in the `Row` union and `merge()` |
| `components/VideoCard.tsx` | One clip: playback, watch-time measurement, rail (Like, Send to a friend, Why this), double-tap like, Why sheet |
| `components/NotForMeSheet.tsx` | Feedback sheet (less / none + Undo). Detoks only: the typical feed can't be steered |
| `components/YourFeed.tsx` | Live strip + panel from the `state` in each answer. Topic colors go by rank (top 5), never by id, so the strip has no duplicates |
| `components/BehindTheScenes.tsx` | Toggleable panel (beside the phone at `lg`, full-screen sheet on phones): how the on-screen clip was picked (each row keeps its `decision`) and "If it picked now" (the latest answer). `Feed`'s `behindScenes` prop: undefined = no slot (compare mode), boolean = slot shown/hidden |
| `lib/personalities.ts` + `components/Landing.tsx` + `Face.tsx` | First screen: "Choose your algorithm". One link per personality, straight to the feed, with a clip from that feed behind it. Portraits are our own drawings |
| `components/AlgorithmEditor.tsx` | "Your algorithm" (Detoks only): bubbles, sliders, rules, bans, Up next. A sheet on phones, beside the phone at `lg`. `Feed.onEdit` saves at once and delays only the request, so a reload never loses an edit |
| `components/Bubbles.tsx` + `lib/bubbles.ts` | The topic bubbles (SVG) and their physics (pure functions). Area = share, outline = wanted, fill = watched. Every bubble carries its name: 13 colors can't be told apart, so color only marks what the viewer turned up |
| `components/SetCard.tsx` | Between sets: an honest summary, one skippable question at a time, break or next set. Copy must follow the measured numbers, whichever way they go |
| `components/SignalsCard.tsx` | Homepage: what each action is worth, from `GET /signals`. Never hard-code these numbers |
| `components/CommentSheet.tsx` | Private comments, stored on the device; only the fact of commenting is sent |
| `components/HorizonProgress.tsx` | "Today's N" progress (finite feeds only) |
| `components/icons/` | Our own line icons — don't import another app's icons |
| `app/*/page.tsx` | Server wrapper in `<Suspense>` around a client component that reads `useSearchParams` (required with `cacheComponents`) |

## Rules that keep it correct

- **Watch time** is measured in `VideoCard` from `timeupdate` deltas (loops and return visits count, seeks don't). The log has one entry per card, replaced by each report: on a like or send at once, and on leaving. Views under 0.3 s with no action are dropped (React StrictMode's dev double-effect).
- **Late answers are dropped** (`asked` in `Feed`): every swipe and action asks again, and applying an old answer would replace the clip the viewer is on. `merge()` keeps unchanged cards' identity so their video doesn't reload.
- **Order of effects matters**: the end card asks for the recap only when it is on screen. React runs all effect cleanups (which log the last card's watch event) before new effects, so the recap covers every clip.
- **Lint `react-hooks/set-state-in-effect`**: don't call state-setting functions synchronously in effects. Trigger loads from callbacks (session `.then`, IntersectionObserver) and reset state by remounting with `key`.
- **Design tokens** are Tailwind theme colors in `app/globals.css` (`bg-ink`, `text-paper`, `text-sage`, `text-ember`, …). No raw `white/…`, `sky-…`, `emerald-…`. Direction, palette and "don't copy" list: `docs/design.md`. Serif (`font-serif`, Fraunces) for reflective moments and big numbers; Inter for chrome.
- **Editorial, not dashboard** (see docs/design.md → References): lead data views with a finding sentence, mono small-caps labels, hairline-ruled lists instead of card stacks, serif numbers.
- **No public counts, no streaks, no variable-reward flourishes.** Ending is the easy primary action on break/cap screens; continuing is a quiet link.

## Tests (Playwright, `apps/web/e2e/`)

- `make e2e` starts the real ranker on a generated fixture (`e2e/fixture/make_fixture.py`, ffmpeg) at :8100 and `next dev` at :3100 with its own build dir, so it runs beside your dev servers. Debug with `npx playwright test --ui`.
- **Import `test` and `expect` from `./fixtures`**, not `@playwright/test`. Each test is a new visitor with an empty profile (fresh browser storage), so tests run in parallel.
- Test what the viewer sees: roles, accessible names, text, a playing `<video>`. Helpers in `e2e/helpers.ts` (`expectClipPlaying`, `swipeToNext`, `playingCard`). `swipeToNext` scrolls over the playing card (works when the phone column is centred) and waits for the swipe to land — never assert right after a wheel event. For a laptop layout, `test.use({ viewport, isMobile: false, hasTouch: false })` inside a `describe` (not a whole device preset; that forces a new worker).
- Give new controls an accessible name (`aria-label`) and state (`aria-pressed`) — that is both accessibility and the test hook. Buttons with a visible detail line get `aria-label` = the label and `aria-describedby` = the detail, or their accessible names run together. Labels that carry data use a `Name: value` form (the topic chip is `aria-label="Topic: Food"`) so tests can read the value.
- Tests can't judge looks. After a visual change, screenshot the real app (real clips at `localhost:3000` with `make ranker` + `make web`) and look at it.

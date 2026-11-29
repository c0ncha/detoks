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
| `components/Feed.tsx` | One ranker session: paging, rows (`video` / `break` / `end`), progress, event posting. New in-feed card types go in the `Row` union |
| `components/VideoCard.tsx` | One clip: playback, watch-time measurement, rail (Like, Send to a friend, Why this), double-tap like, Why sheet |
| `components/NotForMeSheet.tsx` | Feedback sheet (less / none + Undo); `Feed.onFeedback` posts it and drops loaded cards of a blocked topic |
| `components/YourFeed.tsx` | Live strip + panel from `GET /state`. `Feed.refreshState()` re-reads it after events, feedback and reset — call it after anything new that can change ranker beliefs. Topic colors go by rank (top 5), never by id, so the strip has no duplicates |
| `components/BehindTheScenes.tsx` | Toggleable panel (beside the phone at `lg`, full-screen sheet on phones): how the on-screen clip's batch was chosen (each video row keeps its batch's `decision`) and a live "If it picked now" preview that `refreshState` re-fetches only while the panel is open. `Feed`'s `behindScenes` prop: undefined = no slot (compare mode), boolean = slot shown/hidden |
| `lib/roadmap.ts` + `components/Roadmap.tsx` | Home-page "Still to build" checklist. Delete an item when it ships; keep it ~10 items and in step with PLAN.md |
| `components/HorizonProgress.tsx` | "Today's N" progress (finite feeds only) |
| `components/icons/` | Our own line icons — don't import another app's icons |
| `app/*/page.tsx` | Server wrapper in `<Suspense>` around a client component that reads `useSearchParams` (required with `cacheComponents`) |

## Rules that keep it correct

- **Watch time** is measured in `VideoCard` from `timeupdate` deltas (loops count, seeks don't) and posted once per leave. Events under 0.3 s with no action are dropped — that's React StrictMode's dev double-effect.
- **Order of effects matters**: the end card fetches the recap only when it is on screen and after `pendingEvents` settle; React runs all effect cleanups (which post leave events) before new effects. Don't fetch summary data earlier.
- **Lint `react-hooks/set-state-in-effect`**: don't call state-setting functions synchronously in effects. Trigger loads from callbacks (session `.then`, IntersectionObserver) and reset state by remounting with `key`.
- **Design tokens** are Tailwind theme colors in `app/globals.css` (`bg-ink`, `text-paper`, `text-sage`, `text-ember`, …). No raw `white/…`, `sky-…`, `emerald-…`. Direction, palette and "don't copy" list: `docs/design.md`. Serif (`font-serif`, Fraunces) for reflective moments and big numbers; Inter for chrome.
- **Editorial, not dashboard** (see docs/design.md → References): lead data views with a finding sentence, mono small-caps labels, hairline-ruled lists instead of card stacks, serif numbers.
- **No public counts, no streaks, no variable-reward flourishes.** Ending is the easy primary action on break/cap screens; continuing is a quiet link.

## Tests (Playwright, `apps/web/e2e/`)

- `make e2e` starts the real ranker on a generated fixture (`e2e/fixture/make_fixture.py`, ffmpeg) at :8100 and `next dev` at :3100 with its own build dir, so it runs beside your dev servers. Debug with `npx playwright test --ui`.
- **Import `test` and `expect` from `./fixtures`**, not `@playwright/test`: it resets every persona's history, feedback and learning before each test, because the API keeps them across sessions. The suite runs one test at a time for the same reason.
- Test what the viewer sees: roles, accessible names, text, a playing `<video>`. Helpers in `e2e/helpers.ts` (`expectClipPlaying`, `swipeToNext`, `playingCard`). `swipeToNext` scrolls over the playing card (works when the phone column is centred) and waits for the swipe to land — never assert right after a wheel event. For a laptop layout, `test.use({ viewport, isMobile: false, hasTouch: false })` inside a `describe` (not a whole device preset; that forces a new worker).
- Give new controls an accessible name (`aria-label`) and state (`aria-pressed`) — that is both accessibility and the test hook. Buttons with a visible detail line get `aria-label` = the label and `aria-describedby` = the detail, or their accessible names run together. Labels that carry data use a `Name: value` form (the topic chip is `aria-label="Topic: Food"`) so tests can read the value.
- Tests can't judge looks. After a visual change, screenshot the real app (real clips at `localhost:3000` with `make ranker` + `make web`) and look at it.

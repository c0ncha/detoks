# CLAUDE.md

Guidance for Claude Code (and humans) working in this repo. This file stays short on purpose: area details live in skills that load only when a task needs them.

## Project

Detoks is the CMU 17-200 final project: a proof-of-concept short-form video app comparing a watch-time **Baseline** recommender against a well-being-first **Detoks** recommender.

- [PLAN.md](PLAN.md): architecture, milestones and open decisions. Read it before proposing structural changes.
- [docs/background.md](docs/background.md): the ethical argument. Every Detoks feature traces back to a harm listed there.
- [docs/design.md](docs/design.md): the design direction ("a feed with a sunset") and what not to copy.
- **Product direction:** it should feel like TikTok; Detoks is healthier because of what the algorithm picks and how openly it explains itself, not because of friction screens (no breathing breaks, no intention prompts). See docs/design.md → Direction.
- The demo exists to support claims. Never present simulation output as evidence of real well-being outcomes; label it as simulation.

## Which skill to load

| You're working on | Load skill | Covers |
|---|---|---|
| Ranking, scoring, feed policy, sessions, viewer feedback/taste, "why this", API endpoints, `services/ranker` tests | `detoks-ranker` | Package map, ranker contract and invariants, gotchas |
| Anything a user sees: pages, components, styling, feed UI, e2e tests in `apps/web` | `detoks-web` | Next 16 quirks, Feed/VideoCard architecture, design tokens, Playwright conventions |
| The simulation, metrics, results for the writeup | `detoks-sim` | Assumptions, known confounds, honesty rules |
| Dataset download/processing, catalog, subset, harm classifier | `detoks-data` | Dataset rules, pipeline, classifier interface |
| **Before any code change and before every commit** | `detoks-quality` | Tests-first loop, commands, changelog, docs upkeep |

Human-facing setup and "where does my feature go": [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). Commands: `make help`.

## Repo rules

- **The repo is public.** Never commit secrets, `.env` files, raw dataset files, video clips, or reference screenshots from other apps.
- **Tests first.** Write the failing test, see it fail for the right reason, then implement (details: `detoks-quality`). Run `make test` and `make e2e` before every PR.
- **Every change gets a `CHANGELOG.md` line** under Unreleased, and design decisions update PLAN.md in the same commit.

## Branching

> **Bootstrap phase (current):** until the scaffolding is ready for the team, Nathan (with Claude) commits directly to `main` and pushes. The rules below take effect once this note is removed.

- `main` is always demo-able. Never commit directly to `main`; all changes land through a pull request.
- Branch from an up-to-date `main` and name branches `<type>/<short-topic>`, e.g. `feat/baseline-ranker`, `data/subset-selection`, `docs/plan-milestones`.
  - Types: `feat`, `fix`, `data`, `infra`, `docs`, `chore`, `refactor`, `test`.
- One topic per branch. Keep branches short-lived: open a PR early (draft is fine) and merge within a few days.
- Before opening or updating a PR, bring the branch up to date with `git pull origin main` (merge, not rebase, so shared branches never need a force-push).
- PRs merge with a **merge commit** (not squash), so the incremental commit history below is preserved on `main`.
- Delete the branch after merging.

## Commits

Commit incrementally as work and design progress. Each commit should be one coherent step that a teammate can understand from the log alone.

- Format (Conventional Commits): `<type>(<scope>): <summary>`
  - Scopes: `web`, `ranker`, `classify`, `sim`, `data`, `infra`, `plan`, `docs`.
  - Summary: imperative, ≤72 chars, e.g. `feat(ranker): add MMR diversity rerank to detoks ranker`.
- Add a body when the *why* isn't obvious, especially for design decisions: what was decided, the alternatives considered, and the reason.
- **Design decisions go in the repo, not just chat.** When a decision is made (e.g., an open item in PLAN.md is resolved), update PLAN.md in the same commit using the `plan` scope: `docs(plan): choose Cloud Run for ranker hosting`.
- Don't mix unrelated changes in one commit (e.g., a ranker change and a README fix).
- Claude: commit after each completed step without being asked, on the current feature branch. Push and open PRs only when asked.

## Layout

```
apps/web/          Next.js 16 frontend + Playwright e2e        → detoks-web
services/ranker/   `detoks` Python package + FastAPI + pytest   → detoks-ranker
services/classify/ harm classification (batch CLI)              → detoks-data
sim/               offline simulation and metrics               → detoks-sim
data/              download/processing scripts (data gitignored) → detoks-data
docs/              background, design, contributing, data notes
.claude/skills/    the area skills above
```

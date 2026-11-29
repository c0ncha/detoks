---
name: detoks-quality
description: The Detoks definition of done — tests-first workflow, which test suite to use, the commands to run before committing, the changelog, documentation upkeep, and how to report results honestly. Use this before starting any code change in the Detoks repo and again before every commit or PR, and whenever someone asks how to test, verify, review, or keep the codebase consistent.
---

# Detoks quality bar

Several people vibe-code this repo. Consistency comes from everyone doing the same small loop.

## The loop (one behavior at a time)

1. **Pick the seam.** Ranker/API/metrics → pytest in `services/ranker/tests/` (synthetic catalog). Anything a user sees or does → Playwright in `apps/web/e2e/`. Test through public interfaces, never internals.
2. **Write the failing test.** Run it; confirm it fails *for the reason you expect* (read the error). A bug report gets a reproducing test before the fix.
3. **Implement the minimum** to pass. If a test passed on its first run, break the code briefly to prove the test can fail.
4. **Run everything:**
   ```bash
   .venv/bin/python -m pytest -q services/ranker data/tests
   make e2e
   cd apps/web && npm run typecheck && npm run lint
   ```
   For visual changes, also screenshot the real app and look at it.
5. **Update docs in the same commit:** the area skill (`.claude/skills/detoks-*`) if you changed a contract or gotcha, `docs/CONTRIBUTING.md` if you added an extension point, `PLAN.md` if you made a design decision, and a line in `CHANGELOG.md` under **Unreleased**.
6. **Commit** with Conventional Commits (CLAUDE.md), a body explaining *why* for anything non-obvious.

## Changelog

`CHANGELOG.md`, newest first. Add one line per user-visible or developer-visible change under `## Unreleased`, in the right group (Added / Changed / Fixed / Docs). Write it for a teammate who wasn't there.

## Reporting

Say what you verified and how. If tests fail, say so with the output. If something is a placeholder (keyword classifier, in-memory storage, simulated users), say so wherever it shows up. Never present simulation output as evidence of real well-being outcomes.

## Code understandability

- Module docstrings say what the module is for and where its extension points are; keep them true.
- Name things in the project's vocabulary: Baseline/Detoks, session, taste, feed policy, score term, rerank, recap, persona.
- Prefer one obvious place for each kind of change over clever generality.

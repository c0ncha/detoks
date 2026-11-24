---
name: detoks-sim
description: How the Detoks offline simulation (sim/) works, its stated assumptions, metrics, known confounds, and the honesty rules for reporting it. Use this whenever a task touches sim/simulate.py, simulated users, metrics such as topic entropy or minutes watched, comparing Baseline vs Detoks outcomes, charts or claims for the writeup or presentation, or "does Detoks work?" questions.
---

# Detoks simulation

**Simulation, not a well-being study.** Every number, chart and sentence built on it says so. The project's argument (docs/background.md) is undermined by overclaiming, not by an inconvenient result.

## How it works

`sim/simulate.py` runs personas + sampled dataset users through **every registered ranker** for N days via the same `feed.next_batch` the app uses. `SimUser` is the behavior model; its assumptions are listed in the module docstring (watch ratio from interest × typical completion, like/share from logged rates, stopping rule, daily taste drift). Change an assumption → update that docstring and sim/README.md.

Metrics come from `detoks.metrics.session_summary` (shared with the in-app recap) plus sim-only ones in `simulate()`. Output: `sim/out/results.json` (gitignored).

## Known problems (fix before drawing conclusions)

Recorded in `sim/README.md` → "First run": Detoks currently shows *lower* topic entropy. Likely causes: entropy compared across sessions of different lengths (Baseline's are ~2.4× longer), a duration-dominated Baseline, the 78-clip catalog, relevance dominating Detoks's score. Fix the measurement (e.g. compare at equal N videos) before changing ranker weights.

## Rules

- Don't tune weights until the result matches the hypothesis. If you change a weight, say why in the commit body and rerun with the same seed.
- Report seed, users, days and catalog size with every result.
- Anything adapted from outside research (e.g. One Sec's study) is cited as theirs, never as a Detoks result.

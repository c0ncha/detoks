---
name: detoks-data
description: The Detoks data pipeline and harm classifier — the tsinghua ShortVideo dataset, data/download_sample.sh, data/build_catalog.py, data/processed files, category labels, subset selection, and services/classify (HarmClassifier, harm labels). Use this whenever a task touches downloading or processing the dataset, catalog fields, embeddings, user profiles from the log, choosing the video subset, or harm classification/labels.
---

# Detoks data and classification

## Dataset rules (public repo)

- tsinghua-fib-lab ShortVideo_dataset has **no license**: never commit or rehost clips, raw CSVs or `.npy` files. `data/raw/` and `data/processed/` are gitignored; commit only scripts and small manifests (ID lists, `category_labels.csv`).
- The full clip set is 3.3 TB — never bulk-download `raw_file/`. Pick a subset from the interaction log first (PLAN.md open decision; candidate pools in docs/data-notes.md).
- Upstream misspells `interaciton` in some filenames; match names on disk.

## Pipeline

`make data` = `download_sample.sh` (100 clips + metadata, ~2 GB, re-runnable) → `build_catalog.py` → `classify.py`.

`build_catalog.py` writes `data/processed/`:
- `catalog.json` — one record per playable video (fields mirror `detoks.catalog.Video`); engagement rates smoothed toward the global prior (`PRIOR_N`).
- `embeddings.npy` — row i = catalog[i]; 8×256 features mean-pooled, **centered**, unit-normalized.
- `users.json` — per dataset user: root-category affinity (watch-time share, Laplace-smoothed), mean watch ratio.

The interaction CSV has one row per (interaction, tag): dedupe on `user_id, pid, exposed_time`. Root categories only are populated; display names come from `data/category_labels.csv`.

## Harm classification

Labels live in `detoks/harm.py` (`HARM_LABELS`, `FLAG_THRESHOLD`) — add a label there first, tied to a harm in docs/background.md. Classifiers subclass `HarmClassifier` in `services/classify/classify.py` and register in `CLASSIFIERS`; output is `data/processed/harm_labels.json`. The `keyword` classifier is a **placeholder** with known false positives; never report its output as a classifier result. The real approach (CLIP / LLM / both) is an open decision in PLAN.md.

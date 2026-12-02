---
name: detoks-data
description: The Detoks data pipeline and harm classifier — the tsinghua ShortVideo dataset, data/download_sample.sh, data/build_catalog.py, data/processed files, category labels, subset selection, and services/classify (HarmClassifier, harm labels). Use this whenever a task touches downloading or processing the dataset, catalog fields, embeddings, user profiles from the log, choosing the video subset, or harm classification/labels.
---

# Detoks data and classification

## Dataset rules (public repo)

- tsinghua-fib-lab ShortVideo_dataset has **no license**: never commit or rehost clips, raw CSVs or `.npy` files. `data/raw/` and `data/processed/` are gitignored; commit only scripts and small manifests (ID lists, `category_labels.csv`).
- The full clip set is 3.3 TB — never bulk-download `raw_file/`, and never to a laptop. The subset is listed in `data/subset.csv` and copied by the `build-subset` GitHub Actions job into a **private** R2 bucket. That job must never upload artifacts (public repo) and the bucket must never be public.
- Upstream's full `title_en/title_en/` folder holds ASR text, not titles (only `sample_title_en/` has real titles). `build_catalog.py` drops a title identical to the transcript.
- Upstream misspells `interaciton` in some filenames; match names on disk.

## Pipeline

Two pools, same builder:
- **sample** (default, no keys): `make data` = `download_sample.sh` (100 clips + metadata, ~2 GB, re-runnable) → `build_catalog.py` → `classify.py` → `data/processed/`.
- **subset** (622 clips, needs `.env` R2 keys): `select_subset.py` picks clips from the interaction log → `data/subset.csv` (committed). The `build-subset` workflow runs `fetch_subset.py sync` (server → remux to faststart → bucket, resumable, ≤3 connections), then `build_catalog.py --pool subset` + `classify.py` and pushes `processed/` to the bucket. Locally: `make subset-pull` → `data/processed-subset/` (overwrites, since the job rebuilds it). `make ranker` then serves it with signed clip links automatically when `.env` has the R2 keys (`detoks/config.py:choose_catalog`, also used by the sim); `make ranker-sample` forces the sample.
- Bucket layout: `clips/<pid>.mp4`, `meta/{features,title_en,asr_en}/<pid>.*`, `processed/`.
- Tests for these scripts are in `data/tests/` (fake server and bucket); `make test` runs them.

`build_catalog.py` writes `data/processed/`:
- `catalog.json` — one record per playable video (fields mirror `detoks.catalog.Video`); engagement rates smoothed toward the global prior (`PRIOR_N`).
- `embeddings.npy` — row i = catalog[i]; 8×256 features mean-pooled, **centered**, unit-normalized.
- `users.json` — per dataset user: root-category affinity (watch-time share, Laplace-smoothed), mean watch ratio.

The interaction CSV has one row per (interaction, tag): dedupe on `user_id, pid, exposed_time`. Root categories only are populated; display names come from `data/category_labels.csv`.

## Harm classification

Labels live in `detoks/harm.py` (`HARM_LABELS`, `FLAG_THRESHOLD`) — add a label there first, tied to a harm in docs/background.md. Classifiers subclass `HarmClassifier` in `services/classify/classify.py` and register in `CLASSIFIERS`; output is `data/processed/harm_labels.json`. The `keyword` classifier is a **placeholder** with known false positives; never report its output as a classifier result. The real approach (CLIP / LLM / both) is an open decision in PLAN.md.

## Clip labels

`clip_labels.json` (optional, beside `catalog.json`, gitignored): pid → caption, subtopic, keywords, harm scores, `do_together`, confidence. Made once by an LLM reading each clip's Chinese title, tags and transcript; no visuals, no second rater. `Catalog.load` prefers them over the keyword placeholder. Call them "unaudited LLM labels from text". They describe the dataset, so never commit them.

The `demeaning` score (added 2026-12-02) was made differently: the other labels' text, read once, plus two frames of every clip, looked at once, because the clips that mock a group often have no usable text (empty or junk transcripts). Still one rater, still unaudited. Two lessons from that pass: text alone misses on-screen content, and **a clip's metadata can describe a different video** (pid 130066 is titled and tagged as a bodybuilding contest but shows an unrelated prank). `make subset-pull` overwrites the local copy with the bucket's, so push label edits (see PLAN.md, Harm limits) before pulling again.

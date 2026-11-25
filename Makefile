# Detoks dev commands. Run `make help` for the list.
PY ?= .venv/bin/python
# R2 keys for the clip subset live in .env (gitignored; see .env.example).
-include .env
export R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET

.PHONY: help setup data classify ranker web sim test e2e subset subset-pull ranker-subset

help:  ## list commands
	@grep -E '^[a-z0-9-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-14s %s\n", $$1, $$2}'

setup:  ## create .venv, install Python and web deps
	test -d .venv || python3 -m venv .venv
	$(PY) -m pip install -q -r requirements.txt
	cd apps/web && npm install && npx playwright install chromium

data:  ## download the 100-clip sample (~2 GB, skips finished files) and build data/processed
	bash data/download_sample.sh
	$(PY) data/build_catalog.py
	$(PY) services/classify/classify.py

subset:  ## re-pick the clip subset -> data/subset.csv (needs the interaction log from `make data`)
	$(PY) data/select_subset.py

subset-pull:  ## download the subset's catalog from the bucket -> data/processed-subset (a few MB; needs .env)
	$(PY) data/fetch_subset.py pull processed data/processed-subset

ranker-subset:  ## run the API on the subset; clips stream from the bucket via signed links (needs .env)
	cd services/ranker && DETOKS_DATA_DIR=../../data/processed-subset DETOKS_CLIPS=r2 ../../$(PY) -m uvicorn detoks.api:app --reload --host 0.0.0.0 --port 8000

classify:  ## re-run harm classification only
	$(PY) services/classify/classify.py

ranker:  ## run the ranking API on :8000, reachable from your LAN (docs at /docs)
	cd services/ranker && ../../$(PY) -m uvicorn detoks.api:app --reload --host 0.0.0.0 --port 8000

web:  ## run the web app on :3000
	cd apps/web && npm run dev

sim:  ## run the offline simulation (SIMULATION ONLY, see sim/README.md)
	$(PY) sim/simulate.py

test:  ## Python tests (no dataset needed) + web typecheck and lint
	$(PY) -m pytest -q services/ranker data/tests
	cd apps/web && npx tsc --noEmit && npm run lint

e2e:  ## Playwright browser tests: real API + app on a synthetic fixture (needs ffmpeg; no dataset)
	cd apps/web && npm run test:e2e

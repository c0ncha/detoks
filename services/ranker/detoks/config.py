"""Paths and defaults. Override with environment variables; never hard-code machine paths.

Which catalog the API serves (choose_catalog):
  1. DETOKS_DATA_DIR if set (e2e tests, deployments).
  2. The 622-clip cloud subset, if the R2 keys are set (shell or the repo's .env) and `make subset-pull`
     has downloaded its catalog to data/processed-subset/. Clips stream from the bucket via signed links.
  3. Otherwise the local 100-clip sample in data/processed/, with clips served from data/raw.
"""
import os
from pathlib import Path
from typing import MutableMapping

REPO_ROOT = Path(__file__).resolve().parents[3]
R2_VARS = ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET")


def read_env_file(path: Path, environ: MutableMapping[str, str]) -> None:
    """Load KEY=VALUE lines from a .env file into environ, never overriding values already set."""
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        key, sep, value = line.partition("=")
        key, value = key.strip(), value.strip()
        if sep and key and value and not key.startswith("#"):
            environ.setdefault(key, value)


def choose_catalog(environ: MutableMapping[str, str], repo_root: Path) -> tuple[Path, str]:
    """(data dir, clip source: "r2" | "local" | "prefix") for this environment."""
    if "DETOKS_DATA_DIR" in environ:
        return Path(environ["DETOKS_DATA_DIR"]), environ.get("DETOKS_CLIPS", "local")
    subset = repo_root / "data" / "processed-subset"
    if all(environ.get(v) for v in R2_VARS) and (subset / "catalog.json").exists():
        return subset, environ.get("DETOKS_CLIPS", "r2")
    return repo_root / "data" / "processed", environ.get("DETOKS_CLIPS", "local")


read_env_file(REPO_ROOT / ".env", os.environ)
DATA_DIR, CLIPS = choose_catalog(os.environ, REPO_ROOT)
# Local clip files (the sample). In deployment clips come from the bucket (CLIPS = "r2").
CLIP_DIR = Path(os.environ.get("DETOKS_CLIP_DIR", REPO_ROOT / "data" / "raw" / "sample_raw_file"))
CLIP_BASE_URL = os.environ.get("DETOKS_CLIP_BASE_URL", "")  # e.g. a CDN prefix; empty = served by this API
CORS_ORIGINS = [o for o in os.environ.get("DETOKS_CORS_ORIGINS", "").split(",") if o]
# Dev default: the web app on this machine or on a private network (a phone opening http://<laptop-ip>:3000).
# Set DETOKS_CORS_ORIGIN_REGEX to "" in deployment and list the real origin in DETOKS_CORS_ORIGINS.
CORS_ORIGIN_REGEX = os.environ.get(
    "DETOKS_CORS_ORIGIN_REGEX",
    r"https?://(localhost|127\.0\.0\.1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})(:\d+)?",
) or None

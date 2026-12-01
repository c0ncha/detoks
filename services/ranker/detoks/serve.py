"""The deployed API (Vercel; see vercel.json): the same app as detoks.api, served under /api.

At startup it copies the catalog from the private bucket to temporary storage, because the dataset can't be in this
public repo or in a build. Clips play from the bucket through signed links that expire. It needs the R2_* variables.
The dataset's user profiles (users.json) are never deployed; only the hand-written personas are offered.
"""
from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path
from typing import Callable

from fastapi import FastAPI

from . import clips
from .api import create_app
from .catalog import Catalog
from .users import PERSONAS

REQUIRED = ("catalog.json", "embeddings.npy", "harm_labels.json")
OPTIONAL = ("clip_labels.json",)
Download = Callable[[str, Path], None]  # bucket key -> local file


def bucket_download(key: str, dest: Path) -> None:
    import boto3

    e = os.environ
    s3 = boto3.client("s3", endpoint_url=f"https://{e['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                      aws_access_key_id=e["R2_ACCESS_KEY_ID"], aws_secret_access_key=e["R2_SECRET_ACCESS_KEY"],
                      region_name="auto")
    s3.download_file(e["R2_BUCKET"], key, str(dest))


def fetch_catalog(download: Download, dest: Path) -> Path:
    """Copy the catalog files into dest, all or nothing: a half-written catalog must never be served."""
    part = Path(tempfile.mkdtemp(prefix="detoks-"))
    try:
        for name in REQUIRED:
            download(f"processed/{name}", part / name)
        for name in OPTIONAL:
            try:
                download(f"processed/{name}", part / name)
            except Exception as e:
                (part / name).unlink(missing_ok=True)
                print(f"detoks.serve: no {name} ({type(e).__name__}); continuing without it")
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(part, dest, dirs_exist_ok=True)
        return dest
    finally:
        shutil.rmtree(part, ignore_errors=True)


def build(data_dir: Path, clip_url: clips.ClipUrl | None) -> FastAPI:
    outer = FastAPI(title="Detoks", docs_url=None, redoc_url=None, openapi_url=None)
    outer.mount("/api", create_app(Catalog.load(data_dir), dict(PERSONAS), clip_url=clip_url, source="bucket"))
    return outer


def __getattr__(name: str):
    # Lazy, so importing detoks.serve in tests needs no bucket.
    if name == "app":
        globals()["app"] = build(fetch_catalog(bucket_download, Path(tempfile.gettempdir()) / "detoks-catalog"),
                                 clips.from_env(mode="r2"))
        return globals()["app"]
    raise AttributeError(name)

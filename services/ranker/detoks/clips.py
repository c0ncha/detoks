"""Where the web app plays each clip from. `create_app(clip_url=...)` takes any `pid -> URL` function.

  local (default)  this API streams files from DETOKS_CLIP_DIR (the 100-clip sample)
  prefix           DETOKS_CLIP_BASE_URL + "/<pid>.mp4" (a public CDN; not for the unlicensed dataset)
  r2               short-lived signed links into the private bucket that data/fetch_subset.py fills

Chosen by config.choose_catalog (r2 for the cloud subset, else local); DETOKS_CLIPS=local|prefix|r2 overrides.
prefix is implied when DETOKS_CLIP_BASE_URL is set.
"""
from __future__ import annotations

import os
from typing import Callable

ClipUrl = Callable[[int], str]


class R2Clips:
    """Signs a GET for clips/<pid>.mp4. Signing is local (no network call); links expire after `expires_s`."""

    def __init__(self, account_id: str, key_id: str, secret: str, bucket: str, expires_s: int = 6 * 3600):
        import boto3  # only needed when clips come from the bucket
        from botocore.config import Config

        self.bucket, self.expires_s = bucket, expires_s
        self.s3 = boto3.client("s3", endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
                               aws_access_key_id=key_id, aws_secret_access_key=secret, region_name="auto",
                               config=Config(signature_version="s3v4"))

    def url(self, pid: int) -> str:
        return self.s3.generate_presigned_url("get_object", Params={"Bucket": self.bucket, "Key": f"clips/{pid}.mp4"},
                                              ExpiresIn=self.expires_s)


def from_env(base_url: str = "", mode: str = "local") -> ClipUrl | None:
    """The clip source for `mode`, or None for clips served by this API."""
    if mode == "local" and base_url:
        mode = "prefix"
    if mode == "local":
        return None
    if mode == "prefix":
        return lambda pid: f"{base_url.rstrip('/')}/{pid}.mp4"
    if mode == "r2":
        e = os.environ
        missing = [v for v in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET") if not e.get(v)]
        if missing:
            raise RuntimeError(f"DETOKS_CLIPS=r2 needs {', '.join(missing)} (see .env.example)")
        return R2Clips(e["R2_ACCOUNT_ID"], e["R2_ACCESS_KEY_ID"], e["R2_SECRET_ACCESS_KEY"], e["R2_BUCKET"]).url
    raise RuntimeError(f"unknown DETOKS_CLIPS={mode!r}; use local, prefix or r2")

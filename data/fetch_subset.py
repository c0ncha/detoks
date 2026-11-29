"""Copy the chosen subset (data/subset.csv) from the dataset server into our private bucket.

Runs in GitHub Actions (.github/workflows/build-subset.yml) so nothing large touches a laptop.
For each clip: download the video, its visual features and English text, remux the video so it
streams (moov atom first, no re-encode), upload, delete the local copy. Resumable: clips already in
the bucket are skipped, so re-running the workflow continues where it stopped.

Bucket layout (Cloudflare R2, private; the dataset has no license, so never make it public):
  clips/<pid>.mp4
  meta/features/<pid>.npy   meta/title_en/<pid>.txt   meta/asr_en/<pid>.txt
  processed/                catalog.json, embeddings.npy, users.json, harm_labels.json

Usage:
  python data/fetch_subset.py sync [--limit 20]          # needs R2_* env vars (see .env.example)
  python data/fetch_subset.py pull meta data/raw/subset  # bucket prefix -> local dir (add --overwrite to refresh)
"""
from __future__ import annotations

import argparse
import csv
import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Protocol

HERE = Path(__file__).resolve().parent
SERVER = "https://fi.ee.tsinghua.edu.cn/datasets/short-video-dataset"
MAX_CONNECTIONS = 3  # the dataset server allows 3 concurrent connections for large files

# What we copy per clip: (name, remote path, bucket key, required?)
FILES = [
    ("clip", "raw_file/{pid}.mp4", "clips/{pid}.mp4", True),
    ("features", "video_feature_total/{pid}.npy", "meta/features/{pid}.npy", True),
    ("title_en", "title_en/title_en/{pid}.txt", "meta/title_en/{pid}.txt", False),
    ("asr_en", "asr_en/{pid}.txt", "meta/asr_en/{pid}.txt", False),
]


def keys_for(pid: int) -> dict[str, str]:
    return {name: key.format(pid=pid) for name, _, key, _ in FILES}


class Server(Protocol):
    def download(self, remote: str, dest: Path) -> bool: ...  # False = no such file


class Bucket(Protocol):
    def keys(self) -> set[str]: ...
    def upload(self, path: Path, key: str) -> None: ...


@dataclass
class SyncResult:
    uploaded: list[int] = field(default_factory=list)
    skipped: list[int] = field(default_factory=list)
    failed: list[tuple[int, str]] = field(default_factory=list)


def faststart(src: Path, dst: Path) -> Path:
    """Remux with the index up front so browsers can start playing before the whole file loads."""
    try:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-c", "copy", "-movflags", "+faststart", str(dst)],
                       check=True, capture_output=True, timeout=120)
        return dst
    except (subprocess.SubprocessError, OSError):
        return src  # still playable, just slower to start


def _copy_one(pid: int, server: Server, bucket: Bucket, workdir: Path,
              remux: Callable[[Path, Path], Path]) -> None:
    d = Path(tempfile.mkdtemp(prefix=f"{pid}-", dir=workdir))
    try:
        staged: list[tuple[Path, str]] = []
        for name, remote, key, required in FILES:
            local = d / Path(remote.format(pid=pid)).name
            if not server.download(remote.format(pid=pid), local):
                if required:
                    raise FileNotFoundError(f"server has no {remote.format(pid=pid)}")
                continue
            if name == "clip":
                local = remux(local, d / f"fast-{local.name}")
            staged.append((local, key.format(pid=pid)))
        # Upload only once everything required is in hand, video last: a clip in the bucket means complete.
        for local, key in sorted(staged, key=lambda s: s[1].startswith("clips/")):
            bucket.upload(local, key)
    finally:
        shutil.rmtree(d, ignore_errors=True)


def sync(pids: list[int], server: Server, bucket: Bucket, workdir: Path, *, limit: int | None = None,
         workers: int = 1, remux: Callable[[Path, Path], Path] = faststart) -> SyncResult:
    have = bucket.keys()
    result = SyncResult()
    todo = []
    for pid in pids:
        (result.skipped if keys_for(pid)["clip"] in have else todo).append(pid)
    todo = todo[:limit] if limit is not None else todo

    def work(pid: int) -> tuple[int, str | None]:
        try:
            _copy_one(pid, server, bucket, workdir, remux)
            return pid, None
        except Exception as e:  # one bad clip must not stop a 600-clip run
            return pid, f"{type(e).__name__}: {e}"

    with ThreadPoolExecutor(max_workers=min(workers, MAX_CONNECTIONS)) as pool:
        for i, (pid, err) in enumerate(pool.map(work, todo), 1):
            if err:
                result.failed.append((pid, err))
            else:
                result.uploaded.append(pid)
            if i % 25 == 0 or i == len(todo):
                print(f"  {i}/{len(todo)}  uploaded {len(result.uploaded)}  failed {len(result.failed)}", flush=True)
    return result


# ---- real adapters ---------------------------------------------------------------------------
class TsinghuaServer:
    """Uses curl (as download_sample.sh does): it uses the OS certificate store, which some Python installs lack."""

    def __init__(self, user: str, password: str, base: str = SERVER):
        self.base, self.auth = base, f"{user}:{password}"

    def download(self, remote: str, dest: Path) -> bool:
        out = subprocess.run(
            ["curl", "-sS", "--retry", "4", "--retry-delay", "3", "--max-time", "300", "-u", self.auth,
             "-o", str(dest), "-w", "%{http_code}", f"{self.base}/{remote}"],
            capture_output=True, text=True)
        code = out.stdout.strip()
        if code == "200":
            return True
        dest.unlink(missing_ok=True)
        if code == "404":
            return False
        raise OSError(f"HTTP {code or '?'} for {remote}: {out.stderr.strip()[:200]}")


class R2Bucket:
    def __init__(self, account_id: str, key_id: str, secret: str, bucket: str):
        import boto3  # only the bucket path needs it

        self.bucket = bucket
        self.s3 = boto3.client("s3", endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
                               aws_access_key_id=key_id, aws_secret_access_key=secret, region_name="auto")

    @classmethod
    def from_env(cls) -> "R2Bucket":
        missing = [v for v in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET") if not os.environ.get(v)]
        if missing:
            sys.exit(f"missing env vars: {', '.join(missing)} (see .env.example)")
        e = os.environ
        return cls(e["R2_ACCOUNT_ID"], e["R2_ACCESS_KEY_ID"], e["R2_SECRET_ACCESS_KEY"], e["R2_BUCKET"])

    def keys(self, prefix: str = "") -> set[str]:
        out = set()
        for page in self.s3.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix):
            out.update(o["Key"] for o in page.get("Contents", []))
        return out

    def upload(self, path: Path, key: str) -> None:
        ctype = {".mp4": "video/mp4", ".json": "application/json", ".txt": "text/plain; charset=utf-8"}.get(path.suffix)
        self.s3.upload_file(str(path), self.bucket, key, ExtraArgs={"ContentType": ctype} if ctype else None)

    def download(self, key: str, dest: Path) -> None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        self.s3.download_file(self.bucket, key, str(dest))


def read_manifest(path: Path) -> list[int]:
    with open(path, newline="") as f:
        return [int(r["pid"]) for r in csv.DictReader(f)]


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sync", help="dataset server -> bucket")
    s.add_argument("--manifest", type=Path, default=HERE / "subset.csv")
    s.add_argument("--limit", type=int, help="copy at most N new clips (trial run)")
    p = sub.add_parser("pull", help="bucket prefix -> local dir (skips files you already have)")
    p.add_argument("prefix")
    p.add_argument("dest", type=Path)
    p.add_argument("--overwrite", action="store_true", help="replace local files (for processed/, which the job rebuilds)")
    u = sub.add_parser("push", help="local dir -> bucket prefix")
    u.add_argument("src", type=Path)
    u.add_argument("prefix")
    args = ap.parse_args()
    bucket = R2Bucket.from_env()

    if args.cmd == "sync":
        pids = read_manifest(args.manifest)
        server = TsinghuaServer(os.environ.get("SV_USER", "videodata"), os.environ.get("SV_PASS", "ShortVideo@10000"))
        with tempfile.TemporaryDirectory() as work:
            r = sync(pids, server, bucket, Path(work), limit=args.limit, workers=MAX_CONNECTIONS)
        print(f"uploaded {len(r.uploaded)}, already there {len(r.skipped)}, failed {len(r.failed)} of {len(pids)}")
        for pid, err in r.failed:
            print(f"  failed {pid}: {err}")
        if r.failed and not r.uploaded:
            sys.exit(1)
    elif args.cmd == "pull":
        prefix = args.prefix.rstrip("/") + "/"
        for key in sorted(bucket.keys(prefix)):
            dest = args.dest / key[len(prefix):]
            if args.overwrite or not dest.exists():
                bucket.download(key, dest)
        print(f"pulled {prefix} -> {args.dest}")
    elif args.cmd == "push":
        for path in sorted(args.src.rglob("*")):
            if path.is_file():
                bucket.upload(path, f"{args.prefix.rstrip('/')}/{path.relative_to(args.src)}")
        print(f"pushed {args.src} -> {args.prefix}")


if __name__ == "__main__":
    main()

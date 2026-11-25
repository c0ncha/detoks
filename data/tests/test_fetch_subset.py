"""The subset download job: dataset server -> (remux) -> private bucket, resumable.

The server and the bucket are faked here; the real ones are thin adapters in fetch_subset.py.
"""
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fetch_subset import faststart, keys_for, sync  # noqa: E402


class FakeServer:
    def __init__(self, files: dict[str, bytes], broken: set[str] = frozenset()):
        self.files, self.broken, self.calls = files, broken, []

    def download(self, remote: str, dest: Path) -> bool:
        """True if fetched, False if the server has no such file; raises on a network error."""
        self.calls.append(remote)
        if remote in self.broken:
            raise OSError("connection reset")
        if remote not in self.files:
            return False
        dest.write_bytes(self.files[remote])
        return True


class FakeBucket:
    def __init__(self, objects: dict[str, bytes] | None = None):
        self.objects = dict(objects or {})

    def keys(self) -> set[str]:
        return set(self.objects)

    def upload(self, path: Path, key: str) -> None:
        self.objects[key] = path.read_bytes()


def server_with(*pids, asr=True):
    files = {}
    for p in pids:
        files[f"raw_file/{p}.mp4"] = b"clip%d" % p
        files[f"video_feature_total/{p}.npy"] = b"feat%d" % p
        files[f"title_en/title_en/{p}.txt"] = b"title %d" % p
        if asr:
            files[f"asr_en/{p}.txt"] = b"speech %d" % p
    return FakeServer(files)


def run(server, bucket, pids, tmp_path, **kw):
    return sync(pids, server, bucket, tmp_path, remux=lambda src, dst: src, **kw)


def test_uploads_clip_features_and_text_for_each_clip(tmp_path):
    bucket = FakeBucket()
    result = run(server_with(1, 2), bucket, [1, 2], tmp_path)
    assert result.uploaded == [1, 2] and result.failed == []
    assert bucket.objects[keys_for(1)["clip"]] == b"clip1"
    assert bucket.objects[keys_for(2)["features"]] == b"feat2"
    assert bucket.objects[keys_for(2)["asr_en"]] == b"speech 2"


def test_skips_clips_already_in_the_bucket(tmp_path):
    bucket = FakeBucket()
    run(server_with(1), bucket, [1], tmp_path)
    server = server_with(1, 2)
    result = run(server, bucket, [1, 2], tmp_path)
    assert result.skipped == [1] and result.uploaded == [2]
    assert not any("/1." in c for c in server.calls)


def test_missing_transcript_is_fine_but_missing_clip_is_a_failure(tmp_path):
    server = server_with(1, asr=False)
    server.files.pop("raw_file/1.mp4")
    server.files.update(server_with(2, asr=False).files)
    bucket = FakeBucket()
    result = run(server, bucket, [1, 2], tmp_path)
    assert result.uploaded == [2] and [pid for pid, _ in result.failed] == [1]
    assert keys_for(2)["asr_en"] not in bucket.objects
    assert keys_for(1)["features"] not in bucket.objects  # a clip is all-or-nothing


def test_a_network_error_on_one_clip_does_not_stop_the_rest(tmp_path):
    server = server_with(1, 2)
    server.broken = {"raw_file/1.mp4"}
    result = run(server, FakeBucket(), [1, 2], tmp_path)
    assert result.uploaded == [2] and result.failed[0][0] == 1


def test_limit_caps_new_downloads_for_a_trial_run(tmp_path):
    result = run(server_with(1, 2, 3), FakeBucket(), [1, 2, 3], tmp_path, limit=2)
    assert result.uploaded == [1, 2]


def test_leaves_no_video_files_behind(tmp_path):
    run(server_with(1, 2), FakeBucket(), [1, 2], tmp_path)
    assert not list(tmp_path.rglob("*.mp4"))


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs ffmpeg")
def test_faststart_moves_the_index_to_the_front_so_clips_stream(tmp_path):
    src, dst = tmp_path / "in.mp4", tmp_path / "out.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=64x64:rate=10", "-t", "1",
                    "-c:v", "libx264", "-movflags", "-faststart", str(src)], check=True)
    out = faststart(src, dst)
    data = out.read_bytes()
    assert out == dst and data.index(b"moov") < data.index(b"mdat")


def test_faststart_falls_back_to_the_original_if_ffmpeg_fails(tmp_path):
    src = tmp_path / "in.mp4"
    src.write_bytes(b"not a video")
    assert faststart(src, tmp_path / "out.mp4") == src

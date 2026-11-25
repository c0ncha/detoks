"""build_catalog for the subset pool: metadata pulled from the bucket, clips stay in the bucket."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_catalog import build  # noqa: E402

COLS = dict(author_id=9, author_fans_count=100, title="标题", tag_name="t", age=30, gender="F",
            cvm_like=False, comment=False, forward=False, collect=False, follow=False, hate=False)


def make_raw(raw: Path, pids_in_log: list[int], pids_with_meta: list[int]) -> None:
    rows = [dict(user_id=u, pid=p, exposed_time=u, watch_time=10, duration=20.0, root_id=12, **COLS)
            for p in pids_in_log for u in range(3)]
    raw.mkdir(parents=True)
    pd.DataFrame(rows).to_csv(raw / "interaction_sampled.csv", index=False)
    meta = raw / "subset"
    for d in ("features", "title_en", "asr_en"):
        (meta / d).mkdir(parents=True)
    rng = np.random.default_rng(0)
    for p in pids_with_meta:
        np.save(meta / "features" / f"{p}.npy", rng.normal(size=(8, 256)).astype(np.float32))
        (meta / "title_en" / f"{p}.txt").write_text(f"Title {p}")
        (meta / "asr_en" / f"{p}.txt").write_text(f"Speech {p}")


def test_subset_pool_uses_manifest_clips_that_have_metadata(tmp_path):
    raw, out = tmp_path / "raw", tmp_path / "out"
    make_raw(raw, pids_in_log=[1, 2, 3], pids_with_meta=[1, 2])
    manifest = tmp_path / "subset.csv"
    pd.DataFrame({"pid": [1, 2, 3, 4]}).to_csv(manifest, index=False)  # 3: no metadata yet, 4: not in log

    build(raw, out, pool="subset", manifest=manifest)

    cat = json.loads((out / "catalog.json").read_text())
    assert [v["pid"] for v in cat] == [1, 2]
    assert cat[1]["title_en"] == "Title 2" and cat[1]["asr_en"] == "Speech 2" and cat[1]["category"] == "Food"
    assert np.load(out / "embeddings.npy").shape == (2, 256)


def test_drops_english_titles_that_are_really_the_transcript(tmp_path):
    # Upstream's full title_en/ folder holds the ASR text, not titles (the sample folder is fine).
    raw, out = tmp_path / "raw", tmp_path / "out"
    make_raw(raw, pids_in_log=[1, 2], pids_with_meta=[1, 2])
    (raw / "subset" / "title_en" / "1.txt").write_text("Speech 1")
    manifest = tmp_path / "subset.csv"
    pd.DataFrame({"pid": [1, 2]}).to_csv(manifest, index=False)

    build(raw, out, pool="subset", manifest=manifest)

    cat = {v["pid"]: v for v in json.loads((out / "catalog.json").read_text())}
    assert cat[1]["title_en"] == "" and cat[1]["asr_en"] == "Speech 1"
    assert cat[2]["title_en"] == "Title 2"

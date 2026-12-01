"""The deployed API: fetches its catalog from the private bucket at startup and answers under /api."""
import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from detoks import serve

VIDEO = {"pid": 7, "duration": 9, "root_id": 2, "category": "Food", "title_en": "Dumplings"}


class FakeBucket:
    def __init__(self, tmp_path, missing=()):
        (tmp_path / "b").mkdir()
        (tmp_path / "b/catalog.json").write_text(json.dumps([VIDEO]))
        (tmp_path / "b/harm_labels.json").write_text("{}")
        (tmp_path / "b/clip_labels.json").write_text(json.dumps({"7": {
            "caption": "Folding dumplings", "subtopic": "Home cooking", "keywords": [], "harm": {}, "do_together": 0}}))
        np.save(tmp_path / "b/embeddings.npy", np.ones((1, 4)))
        self.root, self.missing, self.asked = tmp_path / "b", missing, []

    def __call__(self, key, dest):
        self.asked.append(key)
        name = key.removeprefix("processed/")
        if name in self.missing:
            raise FileNotFoundError(key)
        dest.write_bytes((self.root / name).read_bytes())


def test_the_catalog_comes_from_the_bucket_without_the_interaction_log(tmp_path):
    bucket = FakeBucket(tmp_path)
    data = serve.fetch_catalog(bucket, tmp_path / "out")
    assert {p.name for p in data.iterdir()} == {"catalog.json", "embeddings.npy", "harm_labels.json", "clip_labels.json"}
    assert not any("users" in k for k in bucket.asked)  # dataset users are never deployed


def test_labels_are_optional_but_the_catalog_is_not(tmp_path):
    data = serve.fetch_catalog(FakeBucket(tmp_path, missing=("clip_labels.json",)), tmp_path / "out")
    assert not (data / "clip_labels.json").exists()
    with pytest.raises(FileNotFoundError):
        (tmp_path / "x").mkdir()
        serve.fetch_catalog(FakeBucket(tmp_path / "x", missing=("catalog.json",)), tmp_path / "out2")


def test_a_failed_download_leaves_nothing_half_written(tmp_path):
    with pytest.raises(FileNotFoundError):
        serve.fetch_catalog(FakeBucket(tmp_path, missing=("embeddings.npy",)), tmp_path / "out")
    assert not (tmp_path / "out").exists()


def test_the_app_answers_under_api_only_and_offers_only_personas(tmp_path):
    data = serve.fetch_catalog(FakeBucket(tmp_path), tmp_path / "out")
    client = TestClient(serve.build(data, clip_url=lambda pid: f"https://signed.example/{pid}"))
    assert client.get("/api/health").json()["videos"] == 1
    assert client.get("/health").status_code == 404
    r = client.post("/api/feed", json={"user_id": "you", "ranker": "detoks", "n": 1})
    assert r.json()["items"][0]["title"] == "Folding dumplings"
    assert r.json()["items"][0]["clip_url"] == "https://signed.example/7"
    assert not any(p["user_id"].startswith("u") and p["user_id"][1:].isdigit() for p in client.get("/api/personas").json())

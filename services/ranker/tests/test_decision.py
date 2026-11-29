"""Behind the scenes: what the ranker considered for each batch, and what it would pick right now."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile

RANKERS = ["baseline", "detoks"]


@pytest.fixture
def client(catalog, gamer):
    return TestClient(create_app(catalog, {"gamer": gamer, "a": UserProfile("a", {1: .25, 2: .25, 3: .25, 4: .25})}))


def start(client, ranker, user="gamer"):
    return client.post("/sessions", json={"user_id": user, "ranker": ranker}).json()["session_id"]


@pytest.mark.parametrize("ranker", RANKERS)
def test_each_batch_says_what_was_considered_and_what_was_picked(client, catalog, ranker):
    sid = start(client, ranker)
    batch = client.get(f"/sessions/{sid}/next", params={"n": 3}).json()
    d = batch["decision"]

    assert d["pool"]["total"] == len(catalog) and d["pool"]["considered"] == len(catalog)
    assert d["served_before"] == 0
    picked = [c for c in d["shortlist"] if c["picked"]]
    assert [c["pid"] for c in picked] == [i["pid"] for i in batch["items"]]
    assert len(d["shortlist"]) > len(picked)  # runner-ups are listed too
    assert [c["position"] for c in d["shortlist"]] == list(range(1, len(d["shortlist"]) + 1))
    assert all({"title", "category", "score", "score_rank", "reasons"} <= c.keys() for c in d["shortlist"])


@pytest.mark.parametrize("ranker", RANKERS)
def test_pool_accounts_for_watched_and_hidden_clips(client, catalog, ranker):
    sid = start(client, ranker, user="a")
    served = client.get(f"/sessions/{sid}/next", params={"n": 2}).json()["items"]
    hidden_cat = served[0]["category"]
    client.post(f"/sessions/{sid}/feedback", json={"pid": served[0]["pid"], "kind": "none"})

    pool = client.get(f"/sessions/{sid}/next", params={"n": 2}).json()["decision"]["pool"]
    # Each clip is counted once: hidden (whole topic) first, then already watched, then other rules.
    assert pool["hidden"] == sum(v.category == hidden_cat for v in catalog.videos)
    assert pool["watched"] == sum(i["category"] != hidden_cat for i in served)
    assert pool["filtered"] == 0
    assert pool["total"] == pool["considered"] + pool["watched"] + pool["hidden"] + pool["filtered"]


def test_parent_control_filters_are_counted_separately(client, catalog, kid):
    client = TestClient(create_app(catalog, {"kid": kid}))
    d = client.get(f"/sessions/{start(client, 'detoks', user='kid')}/next", params={"n": 1}).json()["decision"]
    assert d["pool"]["filtered"] == 3  # the three body-image clips in the synthetic catalog


def test_detoks_shows_when_diversity_moved_a_clip_above_higher_scores(client):
    sid = start(client, "detoks")
    d = client.get(f"/sessions/{sid}/next", params={"n": 5}).json()["decision"]
    assert any(c["score_rank"] != c["position"] for c in d["shortlist"])


@pytest.mark.parametrize("ranker", RANKERS)
def test_preview_shows_what_it_would_pick_now_without_serving_anything(client, ranker):
    sid = start(client, ranker, user="a")
    first = client.get(f"/sessions/{sid}/next", params={"n": 1}).json()["items"][0]
    before = client.get(f"/sessions/{sid}/preview").json()
    again = client.get(f"/sessions/{sid}/preview").json()
    assert before["shortlist"] == again["shortlist"]  # previewing doesn't consume anything
    assert before["served_before"] == 1

    client.post(f"/sessions/{sid}/feedback", json={"pid": first["pid"], "kind": "none"})
    after = client.get(f"/sessions/{sid}/preview").json()
    assert first["category"] in {c["category"] for c in before["shortlist"]}
    assert first["category"] not in {c["category"] for c in after["shortlist"]}


def test_preview_is_empty_once_the_feed_has_ended(client):
    sid = client.post("/sessions", json={"user_id": "gamer", "ranker": "detoks", "feed_size": 2}).json()["session_id"]
    client.get(f"/sessions/{sid}/next", params={"n": 2})
    assert client.get(f"/sessions/{sid}/preview").json() is None

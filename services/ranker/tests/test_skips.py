"""Skipping a clip is not a vote for its topic. (It used to be: the second you spent counted as watch time.)"""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile

RANKERS = ["baseline", "detoks"]


@pytest.fixture
def client(catalog):
    balanced = {1: .25, 2: .25, 3: .25, 4: .25}
    return TestClient(create_app(catalog, {"a": UserProfile("a", balanced), "b": UserProfile("b", balanced)}))


def start(client, user, ranker):
    sid = client.post("/sessions", json={"user_id": user, "ranker": ranker}).json()["session_id"]
    return sid, client.get(f"/sessions/{sid}/next", params={"n": 1}).json()["items"][0]


def share(client, sid, category):
    return next(t["share"] for t in client.get(f"/sessions/{sid}/state").json()["topics"] if t["category"] == category)


def skip(client, sid, item):
    client.post(f"/sessions/{sid}/events", json={"pid": item["pid"], "watch_seconds": 0.1 * item["duration"]})


@pytest.mark.parametrize("ranker", RANKERS)
def test_a_skip_does_not_raise_that_topic(client, ranker):
    sid, item = start(client, "a", ranker)
    before = share(client, sid, item["category"])
    skip(client, sid, item)
    state = client.get(f"/sessions/{sid}/state").json()
    assert state["last_change"] == f"Skipped {item['category']} → no change"
    assert share(client, sid, item["category"]) <= before


@pytest.mark.parametrize("ranker", RANKERS)
def test_skips_teach_nothing_for_next_time(client, ranker):
    sid, item = start(client, "a", ranker)
    for _ in range(3):
        skip(client, sid, item)
    a, _ = start(client, "a", ranker)
    b, _ = start(client, "b", ranker)
    assert share(client, a, item["category"]) == pytest.approx(share(client, b, item["category"]))


def test_skipped_seconds_still_count_as_time_spent(client):
    sid, item = start(client, "a", "detoks")
    skip(client, sid, item)
    recap = client.get(f"/sessions/{sid}/recap").json()
    assert recap["minutes_watched"] > 0  # the recap rounds to 0.1 min

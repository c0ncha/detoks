"""GET /sessions/{id}/state: what the ranker currently believes, for the live 'Your feed' strip."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app


@pytest.fixture
def c(catalog, gamer):
    return TestClient(create_app(catalog, {"gamer": gamer}))


def open_feed(c, ranker):
    sid = c.post("/sessions", json={"user_id": "gamer", "ranker": ranker}).json()["session_id"]
    items = c.get(f"/sessions/{sid}/next", params={"n": 12}).json()["items"]  # Baseline serves a gamer 10 Gaming first
    return sid, next(i for i in items if i["category"] != "Gaming")


def share(state, category):
    return next((t["share"] for t in state["topics"] if t["category"] == category), 0.0)


@pytest.mark.parametrize("ranker", ["baseline", "detoks"])
def test_state_shows_topic_shares_strongest_first(c, ranker):
    sid, _ = open_feed(c, ranker)
    state = c.get(f"/sessions/{sid}/state").json()
    shares = [t["share"] for t in state["topics"]]
    assert state["topics"][0]["category"] == "Gaming"
    assert shares == sorted(shares, reverse=True)
    assert sum(shares) == pytest.approx(1.0, abs=1e-3)
    assert state["last_change"] == ""


def test_liking_in_detoks_raises_that_topic_and_says_so(c):
    sid, other = open_feed(c, "detoks")
    before = share(c.get(f"/sessions/{sid}/state").json(), other["category"])
    c.post(f"/sessions/{sid}/events", json={"pid": other["pid"], "watch_seconds": 5, "liked": True})
    state = c.get(f"/sessions/{sid}/state").json()
    assert share(state, other["category"]) > before
    assert state["last_change"] == f"Liked {other['category']} → more {other['category']}"


def test_watching_in_baseline_raises_that_topic_and_says_so(c):
    sid, other = open_feed(c, "baseline")
    c.post(f"/sessions/{sid}/events", json={"pid": other["pid"], "watch_seconds": other["duration"]})
    assert c.get(f"/sessions/{sid}/state").json()["last_change"] == f"Watched {other['category']} → more {other['category']}"


def test_no_videos_like_this_drops_the_topic_from_the_mix(c):
    sid, other = open_feed(c, "detoks")
    c.post(f"/sessions/{sid}/feedback", json={"pid": other["pid"], "kind": "none"})
    state = c.get(f"/sessions/{sid}/state").json()
    assert share(state, other["category"]) == 0.0
    assert other["category"] in state["blocked"]
    assert state["last_change"] == f"No more {other['category']}"

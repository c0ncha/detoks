"""Viewer feedback: 'Show less of this' lowers a topic, 'No videos like this' removes it. Both rankers honor it."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile

RANKERS = ["baseline", "detoks"]


def balanced(uid: str) -> UserProfile:
    return UserProfile(uid, {1: 0.25, 2: 0.25, 3: 0.25, 4: 0.25})


@pytest.fixture
def client(catalog):
    return TestClient(create_app(catalog, {"a": balanced("a"), "b": balanced("b")}))


def start(client, user, ranker):
    sid = client.post("/sessions", json={"user_id": user, "ranker": ranker}).json()["session_id"]
    first = client.get(f"/sessions/{sid}/next", params={"n": 1}).json()["items"][0]
    return sid, first


def categories(client, sid, n):
    return [i["category"] for i in client.get(f"/sessions/{sid}/next", params={"n": n}).json()["items"]]


def feedback(client, sid, pid, kind):
    return client.post(f"/sessions/{sid}/feedback", json={"pid": pid, "kind": kind})


@pytest.mark.parametrize("ranker", RANKERS)
def test_show_less_lowers_that_topic_in_upcoming_videos(client, ranker):
    sid, first = start(client, "a", ranker)
    control, _ = start(client, "b", ranker)
    assert feedback(client, sid, first["pid"], "less").status_code == 200

    cat = first["category"]
    assert categories(client, sid, 8).count(cat) < categories(client, control, 8).count(cat)


@pytest.mark.parametrize("ranker", RANKERS)
def test_no_videos_like_this_removes_the_topic(client, ranker):
    sid, first = start(client, "a", ranker)
    feedback(client, sid, first["pid"], "none")
    assert first["category"] not in categories(client, sid, 20)


@pytest.mark.parametrize("ranker", RANKERS)
def test_feedback_can_be_undone(client, ranker):
    sid, first = start(client, "a", ranker)
    assert feedback(client, sid, first["pid"], "none").status_code == 200
    assert feedback(client, sid, first["pid"], "undo_none").status_code == 200
    assert first["category"] in categories(client, sid, 12)


def test_feedback_confirms_what_changed(client):
    sid, first = start(client, "a", "detoks")
    body = feedback(client, sid, first["pid"], "none").json()
    assert body["message"] == f"You won't see {first['category']} videos. Undo anytime."


def test_rejects_unknown_feedback(client):
    sid, first = start(client, "a", "detoks")
    assert feedback(client, sid, first["pid"], "meh").status_code == 422

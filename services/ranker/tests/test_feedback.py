"""Viewer feedback: 'Show less of this' lowers a topic, 'No videos like this' removes it. Detoks only."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile
from device import Device


@pytest.fixture
def client(catalog):
    return TestClient(create_app(catalog, {"a": UserProfile("a", {1: .25, 2: .25, 3: .25, 4: .25})}))


def test_show_less_lowers_that_topic_in_upcoming_videos(client):
    d, control = Device(client, "a", "detoks"), Device(client, "a", "detoks")
    first = d.items(1)[0]
    control.items(1)
    d.steer(first, "less")
    assert d.categories(8).count(first["category"]) < control.categories(8).count(first["category"])


def test_no_videos_like_this_removes_the_topic(client):
    d = Device(client, "a", "detoks")
    first = d.items(1)[0]
    d.steer(first, "none")
    assert first["category"] not in d.categories(19)


def test_feedback_can_be_undone(client):
    d = Device(client, "a", "detoks")
    first = d.items(1)[0]
    d.steer(first, "none")
    d.steer(first, "undo_none")
    assert first["category"] in d.categories(12)


def test_feedback_confirms_what_changed(client):
    d = Device(client, "a", "detoks")
    first = d.items(1)[0]
    d.steer(first, "none")
    assert d.plan()["message"] == f"You won't see {first['category']} videos. Undo anytime."


def test_rejects_unknown_feedback(client):
    d = Device(client, "a", "detoks")
    d.feedback = {"pid": 1, "kind": "meh"}
    assert client.post("/feed", json=d.body()).status_code == 422

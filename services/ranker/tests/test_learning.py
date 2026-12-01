"""Taste carries over between a viewer's feeds. Baseline learns from watch time; Detoks only from choices."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile
from device import Device


@pytest.fixture
def client(catalog):
    return TestClient(create_app(catalog, {"a": UserProfile("a", {1: .25, 2: .25, 3: .25, 4: .25})}))


def second_feeds(client, ranker, **actions):
    """One viewer engages fully with a topic and skips the rest; an identical control skips everything. Both see
    the same first feed, so only what the first one did differs. Returns (topic, their next feed, control's)."""
    d, control = Device(client, "a", ranker), Device(client, "a", ranker)
    items = d.items(8)
    assert [i["pid"] for i in control.items(8)] == [i["pid"] for i in items]
    topic = items[1]["category"]
    for it in items:
        d.watch(it, 1.0, **actions) if it["category"] == topic else d.watch(it, .01)
        control.watch(it, .01)
    return topic, d.new_feed().categories(8), control.new_feed().categories(8)


def mean_position(categories, topic):
    at = [i for i, cat in enumerate(categories) if cat == topic]
    return sum(at) / len(at)


def test_detoks_learns_from_likes_and_sends_across_feeds(client):
    topic, a, b = second_feeds(client, "detoks", liked=True, shared=True)
    assert a.count(topic) > b.count(topic) or mean_position(a, topic) < mean_position(b, topic)


def test_baseline_learns_from_watch_time_across_feeds(client):
    topic, a, b = second_feeds(client, "baseline")
    assert a.count(topic) > b.count(topic)


def test_detoks_does_not_learn_from_passive_watching(client):
    _, a, b = second_feeds(client, "detoks")
    assert a == b

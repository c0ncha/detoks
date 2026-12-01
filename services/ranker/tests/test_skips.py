"""Skipping a clip is not a vote for its topic. (It used to be: the second you spent counted as watch time.)"""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile
from device import Device

RANKERS = ["baseline", "detoks"]


@pytest.fixture
def client(catalog):
    return TestClient(create_app(catalog, {"a": UserProfile("a", {1: .25, 2: .25, 3: .25, 4: .25})}))


def start(client, ranker):
    d = Device(client, "a", ranker)
    return d, d.items(1)[0]


@pytest.mark.parametrize("ranker", RANKERS)
def test_a_skip_does_not_raise_that_topic(client, ranker):
    d, item = start(client, ranker)
    before = d.share(item["category"])
    d.watch(item, .1)
    assert d.state()["last_change"] == ""  # nothing changed, so it says nothing
    assert d.share(item["category"]) <= before


@pytest.mark.parametrize("ranker", RANKERS)
def test_skips_teach_nothing_for_next_time(client, ranker):
    d, item = start(client, ranker)
    for _ in range(3):
        d.watch(item, .1)
    fresh, _ = start(client, ranker)
    assert d.new_feed().share(item["category"]) == pytest.approx(fresh.share(item["category"]))


def test_skipped_seconds_still_count_as_time_spent(client):
    d, item = start(client, "detoks")
    d.watch(item, .1)
    assert d.recap()["minutes_watched"] > 0

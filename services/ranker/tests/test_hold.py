"""What the viewer set stays set. The note above the strip speaks only when something really changed."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import PERSONAS, UserProfile
from device import Device

MIX = {1: .4, 2: .3, 3: .2, 4: .1}


@pytest.fixture
def client(catalog):
    return TestClient(create_app(catalog, {"a": UserProfile("a", {1: .25, 2: .25, 3: .25, 4: .25}), "you": PERSONAS["you"]}))


def shares(d):
    return {t["category"]: t["share"] for t in d.state()["topics"]}


def test_with_what_i_set_nothing_the_viewer_does_moves_the_mix(client):
    d = Device(client, "a", "detoks")
    d.set_mix(MIX)
    d.hold = True
    before = shares(d)
    for i in d.items(8):
        d.watch(i, 1.0, liked=True, shared=True, commented=True)
    assert shares(d) == before
    d.new_feed()
    assert shares(d) == before


def test_with_what_i_set_and_no_edits_the_starting_mix_holds(client):
    d = Device(client, "a", "detoks")
    d.hold = True
    before = shares(d)
    for i in d.items(8):
        d.watch(i, 1.0, shared=True)
    assert shares(d) == before


def test_with_what_i_set_the_feed_still_follows_the_mix(client):
    d = Device(client, "a", "detoks")
    d.set_mix(MIX)
    d.hold = True
    cats = []
    for _ in range(20):
        item = d.items(1)[0]
        cats.append(item["category"])
        d.watch(item)
    assert abs(cats.count("Gaming") / 20 - .4) <= .1 and abs(cats.count("Food") / 20 - .3) <= .1


def test_learning_from_likes_means_watching_moves_nothing(client):
    d = Device(client, "a", "detoks")
    d.set_mix(MIX)
    before = shares(d)
    for i in d.items(8):
        d.watch(i, 1.0)
    assert shares(d) == before


@pytest.mark.parametrize("ranker", ["baseline", "detoks"])
def test_no_note_when_nothing_changed(client, ranker):
    d = Device(client, "a", ranker)
    d.watch(d.items(1)[0], .05)
    assert d.state()["last_change"] == ""


def test_no_note_for_watching_when_it_learns_from_likes(client):
    d = Device(client, "a", "detoks")
    d.watch(d.items(1)[0], 1.0)
    assert d.state()["last_change"] == ""


def test_the_last_real_change_stays_up_while_they_just_watch(client):
    d = Device(client, "a", "detoks")
    items = d.items(4)
    d.watch(items[0], .5, liked=True)
    note = d.state()["last_change"]
    assert note == f"Liked {items[0]['category']} → more {items[0]['category']}"
    d.watch(items[1], 1.0)
    d.watch(items[2], .05)
    assert d.state()["last_change"] == note


def test_no_stale_note_about_something_before_an_edit(client):
    d = Device(client, "a", "detoks")
    d.watch(d.items(1)[0], 1.0, liked=True)
    d.set_mix(MIX)
    assert d.state()["last_change"] == ""


def test_the_homepage_numbers_say_watching_is_worth_nothing_then(client):
    rows = client.get("/signals").json()["detoks"]
    assert rows[0]["learn_from"] == 0 and rows[0]["watched"] == 0
    assert rows[0]["shared"] > rows[0]["commented"] > rows[0]["liked"] > 0
    held = next(r for r in rows if r["hold"])
    assert held["watched"] == held["liked"] == held["commented"] == held["shared"] == 0

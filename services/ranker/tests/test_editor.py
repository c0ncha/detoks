"""Your algorithm: the mix, sliders, rules and bans a viewer sets, and what the editor needs to show them."""
import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.catalog import Catalog
from detoks.users import PERSONAS, UserProfile
from device import Device

EVEN = {1: .25, 2: .25, 3: .25, 4: .25}
FOOD = 2


@pytest.fixture
def client(catalog, gamer):
    return TestClient(create_app(catalog, {"a": UserProfile("a", EVEN), "gamer": gamer, "you": PERSONAS["you"]}))


def topics(batch):
    return [i["category"] for i in batch["items"]]


def test_design_your_own_starts_with_every_topic_equal(client):
    shares = [t["share"] for t in Device(client, "you", "detoks").state()["topics"]]
    assert shares == pytest.approx([.25] * 4, abs=.01)


def test_one_like_does_not_take_over_a_new_profile(client):
    d = Device(client, "you", "detoks")
    item = d.items(1)[0]
    d.watch(item, liked=True)
    assert .3 < d.share(item["category"]) < .7


def test_state_reports_time_watched_per_topic_across_feeds(client):
    d = Device(client, "a", "detoks")
    first = d.items(1)[0]
    d.watch(first)
    d.new_feed()
    second = next(i for i in d.items(8) if i["category"] == first["category"])
    d.watch(second)
    seconds = {t["category"]: t["watched_seconds"] for t in d.state()["topics"]}
    assert seconds[first["category"]] == pytest.approx(first["duration"] + second["duration"])


def test_a_banned_topic_is_listed_so_it_can_be_allowed_again(client):
    d = Device(client, "a", "detoks")
    d.blocked = [FOOD]
    assert d.state()["banned"] == [{"root_id": FOOD, "category": "Food"}]


def test_learning_after_an_edit_survives_into_the_next_feed(client):
    d = Device(client, "a", "detoks")
    d.set_mix(EVEN)
    food = next(i for i in d.items(8) if i["category"] == "Food")
    d.watch(food, liked=True, shared=True, commented=True)
    before = Device(client, "a", "detoks").share("Food")
    d.new_feed()
    assert d.share("Food") > before


def test_variety_slider_spreads_or_narrows_the_feed(client):
    narrow, wide = Device(client, "gamer", "detoks"), Device(client, "gamer", "detoks")
    narrow.variety, wide.variety = 0, 1
    assert topics(narrow.plan(5)).count("Gaming") >= 3
    assert len(set(topics(wide.plan(4)))) == 4  # every topic there is, before any repeats


def test_learn_from_slider_decides_whether_watching_counts(client):
    chooses, watches = Device(client, "a", "detoks"), Device(client, "a", "detoks")
    watches.learn_from = 1
    items = chooses.items(8)
    watches.items(8)
    for i in items:
        if i["category"] == "Food":
            chooses.watch(i)
            watches.watch(i)
    assert watches.share("Food") > chooses.share("Food") + .1
    assert topics(watches.plan(8)).count("Food") > topics(chooses.plan(8)).count("Food")


@pytest.mark.parametrize("rule", ["food", "Food", " food  "])
def test_a_rule_keeps_matching_clips_out(client, rule):
    d = Device(client, "a", "detoks")
    d.rules = [rule]
    batch = d.plan(10)
    assert "Food" not in topics(batch)
    assert batch["state"]["rules"] == [{"words": rule.strip(), "hides": 10}]
    assert batch["decision"]["pool"]["filtered"] == 10


def test_rules_do_nothing_to_the_typical_feed(client):
    d = Device(client, "a", "baseline")
    before = d.plan(8)["items"]
    d.rules = ["gaming", "food"]
    assert d.plan(8)["items"] == before


def test_rules_match_whole_words_and_their_endings(client):
    count = lambda q: client.get("/rules/matches", params={"words": q}).json()["hides"]
    assert count("sport") == 10      # Sports
    assert count("game") == 0        # not Gaming: different word
    assert count("oo") == 0          # not inside Food
    assert count("food 3") == 1      # a phrase
    assert count("(") == 0 and count("  ") == 0


def test_a_clip_the_viewer_asked_for_says_so(client):
    d = Device(client, "a", "detoks")
    d.set_mix({1: .1, FOOD: .7, 3: .1, 4: .1})
    food = next(i for i in d.items(5) if i["category"] == "Food")
    assert food["why"] == "You turned up Food."


def test_the_typical_feed_tries_something_new_one_time_in_five(client):
    cats = Device(client, "gamer", "baseline").categories(10)
    assert cats[:4] == ["Gaming"] * 4 and cats[4] != "Gaming"
    assert cats[9] not in ("Gaming", cats[4])  # a different topic each time
    assert cats.count("Gaming") == 8


def test_the_typical_feed_follows_what_you_watch(client):
    d = Device(client, "you", "baseline")
    for _ in range(16):
        item = d.items(1)[0]
        d.watch(item, 1.0 if item["category"] == "Beauty" else .05)
    assert d.state()["topics"][0]["category"] == "Beauty"


def test_the_typical_feed_admits_when_it_is_experimenting(client):
    item = Device(client, "gamer", "baseline").items(5)[4]
    assert item["why"] == f"Testing whether you'll watch {item['category']}."


def test_clip_labels_give_captions_keywords_and_harms(tmp_path):
    video = {"pid": 1, "duration": 9, "root_id": 2, "category": "Food", "asr_en": "Hello, I'm a helpful assistant!"}
    (tmp_path / "catalog.json").write_text(json.dumps([video]))
    (tmp_path / "harm_labels.json").write_text(json.dumps({"1": {"violence": .9}}))
    (tmp_path / "clip_labels.json").write_text(json.dumps({"1": {
        "caption": "Making dumplings", "subtopic": "Home cooking", "keywords": ["dumplings", "weight loss"],
        "harm": {"body_image": .6}, "do_together": .7, "confidence": "high"}}))
    np.save(tmp_path / "embeddings.npy", np.ones((1, 4)))
    v = Catalog.load(tmp_path).videos[0]
    assert v.caption == "Making dumplings" and v.harm == {"body_image": .6} and v.do_together == .7
    client = TestClient(create_app(Catalog.load(tmp_path), {}))
    for q in ("weight loss", "cooking", "dumpling"):
        assert client.get("/rules/matches", params={"words": q}).json()["hides"] == 1

"""Detoks comes in sets. After each one the viewer gets an honest summary and decides whether to go on."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import PERSONAS, UserProfile
from device import Device

EVEN = {1: .25, 2: .25, 3: .25, 4: .25}


@pytest.fixture
def client(catalog, gamer):
    for v in catalog.videos:
        v.subtopic = f"{v.category} {'basics' if v.pid % 2 else 'tricks'}"
    return TestClient(create_app(catalog, {"a": UserProfile("a", EVEN), "gamer": gamer, "you": PERSONAS["you"]}))


def finish_set(d, n=8, ratio=.9):
    items = d.items(n)
    for i in items:
        d.watch(i, ratio)
    return items


def test_a_set_ends_and_the_next_one_starts_only_when_asked_for(client):
    d = Device(client, "a", "detoks", feed_size=8)
    first = finish_set(d)
    assert d.plan()["status"]["reason"] == "feed_complete" and not d.plan()["items"]

    d.settings["sets_done"] = 1
    batch = d.next(20)
    assert len(batch["items"]) == 8 and batch["status"]["set_number"] == 2
    assert not {i["pid"] for i in first} & {i["pid"] for i in batch["items"]}


def test_recap_describes_only_the_set_just_finished(client):
    d = Device(client, "a", "detoks", feed_size=8)
    finish_set(d)
    d.settings["sets_done"] = 1
    items = finish_set(d, ratio=.5)
    s = d.recap()["set"]
    assert s["number"] == 2 and s["clips"] == 8
    assert s["seconds"] == pytest.approx(sum(.5 * i["duration"] for i in items), abs=1)


def test_recap_compares_how_well_this_set_and_the_next_fit_by_the_same_score(client):
    d = Device(client, "gamer", "detoks", feed_size=8)
    finish_set(d)
    s = d.recap()["set"]
    assert 0 < s["fit"] <= 1 and 0 < s["next_fit"] <= 1


def test_recap_asks_about_a_clip_they_watched_among_ones_they_did_not(client):
    d = Device(client, "a", "detoks", feed_size=8)
    watched = {i["pid"] for i in finish_set(d)}
    quiz = d.recap()["set"]["quiz"]
    options = {o["pid"] for o in quiz["options"]}
    assert len(options) == 3 and quiz["answer"] in options
    assert options & watched == {quiz["answer"]}
    assert len({o["title"] for o in quiz["options"]}) == 3


def test_no_question_about_clips_that_were_all_skipped(client):
    d = Device(client, "a", "detoks", feed_size=8)
    finish_set(d, ratio=.05)
    assert d.recap()["set"]["quiz"] is None


def test_recap_suggests_a_different_topic_that_is_not_banned(client):
    d = Device(client, "gamer", "detoks", feed_size=8)
    d.blocked = [4]
    finish_set(d)
    s = d.recap()["set"]
    assert s["top"]["category"] == "Gaming"
    assert s["try_topic"]["category"] in ("Food", "Sports")


def test_the_typical_feed_has_no_sets(client):
    d = Device(client, "a", "baseline", feed_size=8)
    finish_set(d, 8)
    assert d.plan()["status"]["state"] == "ok" and d.recap()["set"] is None


# ---- blocking one kind of a topic --------------------------------------------------------------
def test_blocking_a_subtopic_leaves_the_rest_of_the_topic(client):
    d = Device(client, "a", "detoks")
    d.blocked_subtopics = ["Food basics"]
    batch = d.plan(20)
    food = [i["subtopic"] for i in batch["items"] if i["category"] == "Food"]
    assert food and set(food) == {"Food tricks"}


def test_blocking_a_subtopic_confirms_what_changed(client):
    d = Device(client, "a", "detoks")
    item = d.items(1)[0]
    d.blocked_subtopics = [item["subtopic"]]
    d.feedback = {"pid": item["pid"], "kind": "none_sub"}
    assert d.plan()["message"] == f"You won't see {item['subtopic']} videos. Undo anytime."


# ---- what each action is worth ------------------------------------------------------------------
def signals(client):
    return client.get("/signals").json()


def test_detoks_weighs_sends_over_comments_over_likes_over_watching(client):
    e = signals(client)["detoks"][0]
    assert e["learn_from"] == 0
    assert e["shared"] > e["commented"] > e["liked"] > e["watched"] == 0


def test_learning_from_watching_makes_watching_count_for_more(client):
    rows = [r for r in signals(client)["detoks"] if not r["hold"]]
    assert [r["learn_from"] for r in rows] == [0, .5, 1]
    assert rows[0]["watched"] < rows[1]["watched"] < rows[2]["watched"]


def test_the_typical_feed_counts_only_watching(client):
    e = signals(client)["baseline"][0]
    assert e["watched"] > 0 and e["liked"] == e["commented"] == e["shared"] == 0


def test_the_stated_worth_matches_what_actually_happens(client):
    d = Device(client, "you", "detoks")
    item = d.items(1)[0]
    before = d.share(item["category"])
    d.watch(item, 0, shared=True)
    assert 100 * (d.share(item["category"]) - before) == pytest.approx(signals(client)["detoks"][0]["shared"], abs=.6)

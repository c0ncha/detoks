"""The device holds the viewer's profile. The API keeps nothing, so an unreached clip can always be picked again."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile
from device import Device

RANKERS = ["baseline", "detoks"]
EVEN = {1: .25, 2: .25, 3: .25, 4: .25}
FOOD = 2


@pytest.fixture
def client(catalog, gamer):
    return TestClient(create_app(catalog, {"a": UserProfile("a", EVEN), "gamer": gamer}))


@pytest.mark.parametrize("ranker", RANKERS)
def test_the_same_profile_always_gets_the_same_answer(client, ranker):
    d = Device(client, "a", ranker)
    assert d.plan() == d.plan()  # asking consumes nothing


@pytest.mark.parametrize("ranker", RANKERS)
def test_two_viewers_starting_as_the_same_persona_do_not_affect_each_other(client, ranker):
    one, two = Device(client, "a", ranker), Device(client, "a", ranker)
    before = two.plan(8)
    first = one.items(1)[0]
    one.watch(first, liked=True, shared=True)
    one.steer(first, "none")
    one.plan(8)
    assert two.plan(8) == before


def test_turning_a_topic_up_puts_it_in_at_least_two_of_the_next_five(client):
    d = Device(client, "a", "detoks")
    d.set_mix({1: .9, FOOD: .02, 3: .04, 4: .04})
    for item in d.items(3):
        d.watch(item)
    assert [i["category"] for i in d.plan(5)["items"]].count("Food") < 2
    d.set_mix({1: .3, FOOD: .5, 3: .1, 4: .1})
    assert [i["category"] for i in d.plan(5)["items"]].count("Food") >= 2


def test_a_topic_the_viewer_wants_most_of_may_exceed_the_usual_limit(client):
    d = Device(client, "a", "detoks")
    d.set_mix({1: .05, FOOD: .85, 3: .05, 4: .05})
    assert d.categories(5).count("Food") >= 3


def test_the_feed_matches_the_mix_the_viewer_set(client):
    d = Device(client, "a", "detoks")
    mix = {1: .5, FOOD: .3, 3: .2, 4: 0}
    d.set_mix(mix)
    served = d.categories(15)
    for root, name in {1: "Gaming", FOOD: "Food", 3: "Sports", 4: "Beauty"}.items():
        assert abs(served.count(name) / 15 - mix[root]) <= .14, (name, served)


def test_one_like_moves_the_profile_without_taking_it_over(client):
    d = Device(client, "a", "detoks")
    food = next(i for i in d.items(8) if i["category"] == "Food")
    d.watch(food, liked=True)
    assert .3 < d.share("Food") < .6


def test_one_clip_watched_does_not_take_over_the_typical_feed_either(client):
    d = Device(client, "a", "baseline")
    item = d.items(1)[0]
    d.watch(item)
    assert .3 < d.share(item["category"]) < .75


def test_watching_a_topic_on_autopilot_brings_less_of_it_in_detoks(client):
    autopilot, control = Device(client, "a", "detoks"), Device(client, "a", "detoks")
    items = autopilot.items(12)
    control.items(12)
    for i in items:
        autopilot.watch(i, .9 if i["category"] == "Gaming" else .01)
        control.watch(i, .3 if i["category"] == "Gaming" else .01)  # watched, but not mostly through
    assert autopilot.categories(8).count("Gaming") < control.categories(8).count("Gaming")


def test_a_like_brings_more_of_that_topic_in_the_next_few_clips(client):
    liked, control = Device(client, "gamer", "detoks"), Device(client, "gamer", "detoks")
    food = next(i for i in liked.items(8) if i["category"] == "Food")
    control.items(8)
    liked.watch(food, liked=True)
    control.watch(food)
    assert liked.categories(10).count("Food") > control.categories(10).count("Food")


def test_an_edit_replaces_what_was_learned_and_later_likes_still_teach(client):
    d = Device(client, "a", "detoks")
    items = d.items(8)
    food, sport = (next(i for i in items if i["category"] == c) for c in ("Food", "Sports"))
    d.watch(food, liked=True, shared=True)
    d.set_mix(EVEN)
    assert d.share("Food") == pytest.approx(.25, abs=.01)
    d.watch(sport, liked=True)
    assert d.share("Sports") > .3


def test_steering_does_nothing_to_the_typical_feed(client):
    d = Device(client, "a", "baseline")
    first = d.items(1)[0]
    before = d.plan(8)["items"]
    d.steer(first, "none")
    d.set_mix({1: .01, 2: .01, 3: .01, 4: .97})
    assert d.plan(8)["items"] == before


def test_detoks_never_runs_one_topic_past_its_window_limit(client):
    cats = Device(client, "gamer", "detoks").categories(15)
    assert all(cats[i:i + 5].count(c) <= 2 for i in range(11) for c in set(cats))


def test_a_profile_from_an_older_catalog_still_works(client):
    d = Device(client, "a", "detoks")
    d.past, d.history, d.events, d.shown = ([{"pid": 999, "watch_seconds": 3}], [999],
                                            [{"pid": 998, "watch_seconds": 3}], [998])
    assert len(d.plan(5)["items"]) == 5


def test_a_break_is_offered_until_the_viewer_reaches_it(client):
    d = Device(client, "a", "detoks", feed_size=40)
    for item in d.items(20):
        d.watch(item)
    assert d.plan()["status"]["state"] == "break"
    assert d.plan()["status"]["state"] == "break"
    d.last_break_minutes = d.plan()["status"]["minutes_watched"]
    assert d.plan()["status"]["state"] == "ok"


def test_rejects_oversized_profiles(client):
    d = Device(client, "a", "detoks")
    d.past = [{"pid": 1, "watch_seconds": 1}] * 5000
    assert client.post("/feed", json=d.body()).status_code == 422

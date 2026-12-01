"""Behind the scenes: what the ranker considered for each answer."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile
from device import Device

RANKERS = ["baseline", "detoks"]


@pytest.fixture
def client(catalog, gamer, kid):
    return TestClient(create_app(catalog, {"gamer": gamer, "kid": kid,
                                           "a": UserProfile("a", {1: .25, 2: .25, 3: .25, 4: .25})}))


@pytest.mark.parametrize("ranker", RANKERS)
def test_each_answer_says_what_was_considered_and_what_was_picked(client, catalog, ranker):
    batch = Device(client, "gamer", ranker).next(3)
    d = batch["decision"]

    assert d["pool"]["total"] == len(catalog) and d["pool"]["considered"] == len(catalog)
    assert d["served_before"] == 0
    picked = [c for c in d["shortlist"] if c["picked"]]
    assert [c["pid"] for c in picked] == [i["pid"] for i in batch["items"]]
    assert len(d["shortlist"]) > len(picked)  # runner-ups are listed too
    assert [c["position"] for c in d["shortlist"]] == list(range(1, len(d["shortlist"]) + 1))
    assert all({"title", "category", "score", "score_rank", "reasons"} <= c.keys() for c in d["shortlist"])


def test_pool_accounts_for_watched_and_hidden_clips(client, catalog):
    device = Device(client, "a", "detoks")
    served = device.items(2)
    hidden_cat = served[0]["category"]
    device.steer(served[0], "none")

    pool = device.plan(2)["decision"]["pool"]
    # Each clip is counted once: hidden (whole topic) first, then already watched, then other rules.
    assert pool["hidden"] == sum(v.category == hidden_cat for v in catalog.videos)
    assert pool["watched"] == sum(i["category"] != hidden_cat for i in served)
    assert pool["filtered"] == 0
    assert pool["total"] == pool["considered"] + pool["watched"] + pool["hidden"] + pool["filtered"]


def test_parent_control_filters_are_counted_separately(client):
    d = Device(client, "kid", "detoks").plan(1)["decision"]
    assert d["pool"]["filtered"] == 3  # the three body-image clips in the synthetic catalog


def test_detoks_shows_when_diversity_moved_a_clip_above_higher_scores(client):
    d = Device(client, "gamer", "detoks").plan(5)["decision"]
    assert any(c["score_rank"] != c["position"] for c in d["shortlist"])

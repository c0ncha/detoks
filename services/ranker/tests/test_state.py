"""The `state` in each answer: what the ranker currently believes, for the live 'Your feed' strip."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from device import Device


@pytest.fixture
def c(catalog, gamer):
    return TestClient(create_app(catalog, {"gamer": gamer}))


def open_feed(c, ranker):
    d = Device(c, "gamer", ranker)
    return d, next(i for i in d.items(12) if i["category"] != "Gaming")  # Baseline serves a gamer 10 Gaming first


@pytest.mark.parametrize("ranker", ["baseline", "detoks"])
def test_state_shows_topic_shares_strongest_first(c, ranker):
    d, _ = open_feed(c, ranker)
    state = d.state()
    shares = [t["share"] for t in state["topics"]]
    assert state["topics"][0]["category"] == "Gaming"
    assert shares == sorted(shares, reverse=True)
    assert sum(shares) == pytest.approx(1.0, abs=1e-3)
    assert state["last_change"] == ""


def test_liking_in_detoks_raises_that_topic_and_says_so(c):
    d, other = open_feed(c, "detoks")
    before = d.share(other["category"])
    d.watch(other, .2, liked=True)
    assert d.share(other["category"]) > before
    assert d.state()["last_change"] == f"Liked {other['category']} → more {other['category']}"


def test_watching_in_baseline_raises_that_topic_and_says_so(c):
    d, other = open_feed(c, "baseline")
    d.watch(other)
    assert d.state()["last_change"] == f"Watched {other['category']} → more {other['category']}"


def test_no_videos_like_this_drops_the_topic_from_the_mix(c):
    d, other = open_feed(c, "detoks")
    d.steer(other, "none")
    state = d.state()
    assert d.share(other["category"]) == 0.0
    assert other["category"] in state["blocked"]
    assert state["last_change"] == f"No more {other['category']}"


def test_acting_on_your_top_topic_is_reported_as_more_of_it(c):
    d = Device(c, "gamer", "detoks")
    top = d.items(1)[0]
    before = d.share("Gaming")
    d.watch(top, commented=True)
    assert top["category"] == "Gaming" and d.share("Gaming") > before
    assert d.state()["last_change"] == "Commented on Gaming → more Gaming"

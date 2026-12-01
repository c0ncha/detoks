"""Like any short-video app, a new feed doesn't replay what the viewer already saw in earlier feeds."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile
from device import Device

RANKERS = ["baseline", "detoks"]


@pytest.fixture
def client(catalog):
    return TestClient(create_app(catalog, {"a": UserProfile("a", {1: .25, 2: .25, 3: .25, 4: .25})}))


@pytest.mark.parametrize("ranker", RANKERS)
def test_a_new_feed_shows_clips_the_viewer_has_not_seen(client, catalog, ranker):
    d = Device(client, "a", ranker, feed_size=10)
    first = [i["pid"] for i in d.items(10)]
    batch = d.new_feed().next(10)
    second = [i["pid"] for i in batch["items"]]
    assert len(second) == 10 and not set(first) & set(second)
    assert batch["decision"]["pool"]["watched"] == 10
    assert batch["decision"]["pool"]["considered"] == len(catalog) - 10


@pytest.mark.parametrize("ranker", RANKERS)
def test_once_everything_is_seen_it_reshows_the_longest_ago_first(client, catalog, ranker):
    d, seen = Device(client, "a", ranker, feed_size=10), []
    for _ in range(len(catalog) // 10):
        seen += [i["pid"] for i in d.items(10)]
        d.new_feed()
    assert sorted(seen) == sorted(v.pid for v in catalog.videos)

    again = [i["pid"] for i in d.items(5)]
    assert len(again) == 5 and set(again) <= set(seen[: len(seen) // 2])  # from the older half of what they saw

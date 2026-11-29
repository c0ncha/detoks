"""Like any short-video app, a new feed doesn't replay what the viewer already saw in earlier feeds."""
import pytest
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile

RANKERS = ["baseline", "detoks"]


@pytest.fixture
def client(catalog):
    return TestClient(create_app(catalog, {"a": UserProfile("a", {1: .25, 2: .25, 3: .25, 4: .25})}))


def session(client, ranker, size=10):
    return client.post("/sessions", json={"user_id": "a", "ranker": ranker, "feed_size": size}).json()["session_id"]


def watch(client, sid, n):
    batch = client.get(f"/sessions/{sid}/next", params={"n": n}).json()
    return [i["pid"] for i in batch["items"]], batch["decision"]


@pytest.mark.parametrize("ranker", RANKERS)
def test_a_new_feed_shows_clips_the_viewer_has_not_seen(client, catalog, ranker):
    first, _ = watch(client, session(client, ranker), 10)
    second, d = watch(client, session(client, ranker), 10)
    assert len(second) == 10 and not set(first) & set(second)
    assert d["pool"]["watched"] == 10 and d["pool"]["considered"] == len(catalog) - 10


@pytest.mark.parametrize("ranker", RANKERS)
def test_once_everything_is_seen_it_reshows_the_longest_ago_first(client, catalog, ranker):
    seen = []
    for _ in range(len(catalog) // 10):
        pids, _ = watch(client, session(client, ranker), 10)
        seen += pids
    assert sorted(seen) == sorted(v.pid for v in catalog.videos)

    again, _ = watch(client, session(client, ranker), 5)
    assert len(again) == 5
    assert set(again) <= set(seen[: len(seen) // 2])  # from the older half of what they saw


def test_each_ranker_keeps_its_own_history_so_compare_mode_is_fair(client, catalog):
    watch(client, session(client, "baseline"), 10)
    _, d = watch(client, session(client, "detoks"), 5)
    assert d["pool"]["considered"] == len(catalog)


@pytest.mark.parametrize("ranker", RANKERS)
def test_reset_forgets_what_was_seen_too(client, catalog, ranker):
    watch(client, session(client, ranker), 10)
    client.delete("/users/a/taste")
    _, d = watch(client, session(client, ranker), 5)
    assert d["pool"]["considered"] == len(catalog)

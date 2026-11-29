"""Taste persists across a viewer's sessions. Baseline learns from watch time; Detoks only from choices."""
from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.users import UserProfile


def balanced(uid):
    return UserProfile(uid, {1: 0.25, 2: 0.25, 3: 0.25, 4: 0.25})


def client_for(catalog):
    return TestClient(create_app(catalog, {"a": balanced("a"), "b": balanced("b")}))


def new_session(c, user, ranker):
    return c.post("/sessions", json={"user_id": user, "ranker": ranker}).json()["session_id"]


def batch(c, sid, n):
    return c.get(f"/sessions/{sid}/next", params={"n": n}).json()["items"]


def watch(c, sid, item, full=True, **actions):
    seconds = item["duration"] if full else 0.5
    c.post(f"/sessions/{sid}/events", json={"pid": item["pid"], "watch_seconds": seconds, **actions})


def first_session_favoring_one_topic(c, ranker, control=True, **actions):
    """Viewer 'a' engages fully with one topic and skips the rest. Returns that topic.

    With control=True, identical viewer 'b' sits through the same first session skipping everything, so
    both have the same viewing history and only what 'a' did differs."""
    sid = new_session(c, "a", ranker)
    items = batch(c, sid, 8)
    topic = items[1]["category"]  # not the first pick, so it isn't already the top topic
    for it in items:
        if it["category"] == topic:
            watch(c, sid, it, full=True, **actions)
        else:
            watch(c, sid, it, full=False)
    if control:
        sid_b = new_session(c, "b", ranker)
        assert [i["pid"] for i in batch(c, sid_b, 8)] == [i["pid"] for i in items]
        for it in items:
            watch(c, sid_b, it, full=False)
    return topic


def count_in_next_session(c, user, ranker, topic, n=8):
    return next_session(c, user, ranker, n).count(topic)


def next_session(c, user, ranker, n=8):
    return [i["category"] for i in batch(c, new_session(c, user, ranker), n)]


def mean_position(categories, topic):
    """Detoks caps a topic at 3 clips per session, so learning shows up in *where* they come, not how many."""
    at = [i for i, cat in enumerate(categories) if cat == topic]
    return sum(at) / len(at)


def test_detoks_learns_from_likes_and_sends_across_sessions(catalog):
    c = client_for(catalog)
    topic = first_session_favoring_one_topic(c, "detoks", liked=True, shared=True)
    a, b = next_session(c, "a", "detoks"), next_session(c, "b", "detoks")
    assert mean_position(a, topic) < mean_position(b, topic)


def test_baseline_learns_from_watch_time_across_sessions(catalog):
    c = client_for(catalog)
    topic = first_session_favoring_one_topic(c, "baseline")
    assert count_in_next_session(c, "a", "baseline", topic) > count_in_next_session(c, "b", "baseline", topic)


def test_detoks_does_not_learn_from_passive_watching(catalog):
    c = client_for(catalog)
    first_session_favoring_one_topic(c, "detoks")  # 'a' watched one topic fully, no likes or sends; 'b' skipped all
    assert next_session(c, "a", "detoks") == next_session(c, "b", "detoks")


def test_reset_forgets_what_was_learned_and_blocked(catalog):
    c = client_for(catalog)
    topic = first_session_favoring_one_topic(c, "detoks", control=False, liked=True, shared=True)
    sid = new_session(c, "a", "detoks")
    other = next(i for i in batch(c, sid, 8) if i["category"] != topic)
    c.post(f"/sessions/{sid}/feedback", json={"pid": other["pid"], "kind": "none"})

    assert c.delete("/users/a/taste").status_code == 200
    fresh_a = [i["category"] for i in batch(c, new_session(c, "a", "detoks"), 8)]
    fresh_b = [i["category"] for i in batch(c, new_session(c, "b", "detoks"), 8)]
    assert fresh_a == fresh_b

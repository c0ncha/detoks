"""Harm limits: "a few, never a flood". Detoks caps how often flagged clips appear, however much the viewer
watches them; it doesn't ban them. Baseline has no such limit."""
import numpy as np
import pytest

from detoks.catalog import Catalog, Video
from detoks.feed import next_batch
from detoks.harm import FLAG_THRESHOLD, HARM_LABELS
from detoks.rankers import BaselineRanker, DetoksRanker
from detoks.session import Session, SessionSettings, WatchEvent
from detoks.users import UserProfile

CATS = {1: "Gaming", 2: "Food", 3: "Sports", 4: "Beauty"}


def harm_for(c: int, i: int) -> dict[str, float]:
    """Most Beauty clips are body-image content, half of Sports is violent, a few Food clips demean a group."""
    h = {label: 0.0 for label in HARM_LABELS}
    if c == 4 and i < 12:
        h["body_image"] = 0.9
    if c == 3 and i < 8:
        h["violence"] = 0.8
    if c == 2 and i < 3:
        h["demeaning"] = 0.8
    return h


@pytest.fixture
def harmful_catalog() -> Catalog:
    rng = np.random.default_rng(1)
    videos, embs = [], []
    centers = {c: rng.normal(size=16) for c in CATS}
    pid = 1
    for c, name in CATS.items():
        for i in range(15):
            videos.append(Video(pid=pid, duration=30, root_id=c, category=name, title_en=f"{name} {i}",
                                stats={"mean_watch_ratio": 0.5, "cvm_like_rate": 0.01 * i}, harm=harm_for(c, i)))
            e = centers[c] + 0.3 * rng.normal(size=16)
            embs.append(e / np.linalg.norm(e))
            pid += 1
    return Catalog(videos, np.array(embs))


def binge(ranker, user, n_batches=6, n=5, **settings):
    """Watch every clip to the end and like it: the strongest 'more of this' a viewer can send."""
    s = Session(user, ranker.name, SessionSettings(feed_size=60))
    for _ in range(n_batches):
        for r in next_batch(ranker, s, n).items:
            s.record(WatchEvent(r.video.pid, r.video.root_id, r.video.duration, r.video.duration, liked=True))
    return s


def labels_of(catalog, pid):
    return {label for label, score in catalog.get(pid).harm.items() if score >= FLAG_THRESHOLD}


def worst_window(catalog, served, label=None):
    """Most flagged clips (of one label, or of any) in any HARM_WINDOW clips in a row."""
    w = DetoksRanker.HARM_WINDOW
    hit = [bool(labels_of(catalog, p) & {label}) if label else bool(labels_of(catalog, p)) for p in served]
    return max(sum(hit[i:i + w]) for i in range(max(1, len(hit) - w + 1)))


def test_demeaning_is_a_harm_label():
    assert "demeaning" in HARM_LABELS


@pytest.fixture
def beauty_fan() -> UserProfile:
    return UserProfile("fan", {1: 0.02, 2: 0.02, 3: 0.02, 4: 0.94})


def test_detoks_shows_at_most_one_per_category_in_any_window(harmful_catalog, beauty_fan):
    s = binge(DetoksRanker(harmful_catalog), beauty_fan)
    for label in ("body_image", "violence", "demeaning"):
        assert worst_window(harmful_catalog, s.served, label) <= DetoksRanker.HARM_CAP_PER_LABEL, label


def test_detoks_caps_all_flagged_clips_together(harmful_catalog):
    everything = UserProfile("all", {1: 0.01, 2: 0.33, 3: 0.33, 4: 0.33})
    s = binge(DetoksRanker(harmful_catalog), everything)
    assert worst_window(harmful_catalog, s.served) <= DetoksRanker.HARM_CAP_TOTAL


def test_detoks_limits_rather_than_bans(harmful_catalog, beauty_fan):
    s = binge(DetoksRanker(harmful_catalog), beauty_fan)
    assert any(labels_of(harmful_catalog, p) for p in s.served), "flagged clips still appear, just not many"


def test_cap_holds_even_when_the_viewer_turns_the_topic_up(harmful_catalog, beauty_fan):
    ranker = DetoksRanker(harmful_catalog)
    s = Session(beauty_fan, "detoks", SessionSettings(feed_size=60))
    s.taste.mix = {4: 1.0}
    for _ in range(6):
        for r in next_batch(ranker, s, 5).items:
            s.record(WatchEvent(r.video.pid, r.video.root_id, r.video.duration, r.video.duration, liked=True))
    assert worst_window(harmful_catalog, s.served, "body_image") <= DetoksRanker.HARM_CAP_PER_LABEL


def test_baseline_has_no_harm_limit(harmful_catalog, beauty_fan):
    s = binge(BaselineRanker(harmful_catalog), beauty_fan)
    assert worst_window(harmful_catalog, s.served, "body_image") > DetoksRanker.HARM_CAP_PER_LABEL


def test_shown_flagged_clip_says_it_is_limited(harmful_catalog, beauty_fan):
    s = binge(DetoksRanker(harmful_catalog), beauty_fan, n_batches=1)
    ranked = DetoksRanker(harmful_catalog).rank(beauty_fan, s, DetoksRanker(harmful_catalog).candidates(beauty_fan, s))
    flagged = next(r for r in ranked if r.video.flagged)
    assert "body image" in flagged.limit_note and f"1 in {DetoksRanker.HARM_WINDOW}" in flagged.limit_note


def test_clip_picked_instead_of_a_held_back_one_says_so(harmful_catalog, beauty_fan):
    ranker = DetoksRanker(harmful_catalog)
    s = binge(ranker, beauty_fan, n_batches=2)
    ranked = ranker.rank(beauty_fan, s, ranker.candidates(beauty_fan, s))
    notes = [r.limit_note for r in ranked[:5]]
    assert any(n.startswith("Held back") for n in notes), notes


def test_limit_notes_reach_the_api(harmful_catalog, beauty_fan):
    from fastapi.testclient import TestClient
    from detoks.api import create_app
    client = TestClient(create_app(harmful_catalog, {"fan": beauty_fan}))
    r = client.post("/feed", json={"user_id": "fan", "ranker": "detoks", "n": 5})
    assert r.status_code == 200, r.text
    assert all("limit_note" in i for i in r.json()["items"])

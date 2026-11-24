"""Every pick carries a plain-language reason the viewer can read in "Why this"."""
from fastapi.testclient import TestClient

from detoks.api import create_app


def first_item(client, ranker, user="gamer"):
    sid = client.post("/sessions", json={"user_id": user, "ranker": ranker}).json()["session_id"]
    return sid, client.get(f"/sessions/{sid}/next", params={"n": 5}).json()["items"]


def test_detoks_explains_an_interest_match_in_words(catalog, gamer):
    client = TestClient(create_app(catalog, {"gamer": gamer}))
    _, items = first_item(client, "detoks")
    top = items[0]
    assert top["category"] == "Gaming"
    assert top["why"] == "Gaming is one of your interests."


def test_detoks_labels_picks_that_widen_the_mix(catalog, gamer):
    client = TestClient(create_app(catalog, {"gamer": gamer}))
    _, items = first_item(client, "detoks")
    outside = [i for i in items if i["category"] != "Gaming"]
    assert outside, "the diversity rerank should mix in another topic within 5"
    assert outside[0]["why"] == f"Something different to widen your mix: {outside[0]['category']}."


def test_baseline_is_honest_that_it_predicts_watch_time(catalog, gamer):
    client = TestClient(create_app(catalog, {"gamer": gamer}))
    _, items = first_item(client, "baseline")
    assert items[0]["why"].startswith("Picked because you're likely to watch it for about ")

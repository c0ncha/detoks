"""Where the app plays clips from: this API (local sample), a CDN prefix, or signed links to the private bucket."""
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient

from detoks.api import create_app
from detoks.clips import R2Clips


def first_clip_url(client) -> tuple[int, str]:
    sid = client.post("/sessions", json={"user_id": "gamer", "ranker": "detoks"}).json()["session_id"]
    item = client.get(f"/sessions/{sid}/next", params={"n": 1}).json()["items"][0]
    return item["pid"], item["clip_url"]


def test_feed_items_use_the_configured_clip_source(catalog, gamer):
    client = TestClient(create_app(catalog, {"gamer": gamer}, clip_url=lambda pid: f"https://cdn.example/v/{pid}.mp4"))
    pid, url = first_clip_url(client)
    assert url == f"https://cdn.example/v/{pid}.mp4"


def test_r2_links_are_signed_short_lived_and_point_at_the_clip():
    url = R2Clips("acct", "key-id", "secret", "detoks-clips", expires_s=3600).url(42)
    u = urlparse(url)
    q = parse_qs(u.query)
    assert u.netloc.startswith("acct.r2.cloudflarestorage.com") or u.netloc.startswith("detoks-clips.acct")
    assert u.path.endswith("clips/42.mp4")
    assert q["X-Amz-Expires"] == ["3600"] and "X-Amz-Signature" in q
    assert "secret" not in url

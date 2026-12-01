from fastapi.testclient import TestClient

from detoks.api import create_app
from device import Device


def test_feed_flow(catalog, gamer, tmp_path):
    client = TestClient(create_app(catalog, {"gamer": gamer}, clip_dir=tmp_path))
    assert client.get("/health").json()["videos"] == len(catalog)

    d = Device(client, "gamer", "detoks", feed_size=6)
    batch = d.next(4)
    assert len(batch["items"]) == 4 and batch["status"]["state"] == "ok"
    first = batch["items"][0]
    assert first["clip_url"].endswith(f"/clips/{first['pid']}.mp4")

    d.watch(first, shared=True)
    assert len(d.items(4)) == 2
    ended = d.next()
    assert ended["status"]["state"] == "ended" and not ended["items"] and ended["decision"] is None

    recap = d.recap()
    assert recap["shares"] == 1 and recap["videos_served"] == 6


def test_rejects_unknown_ranker_and_user(catalog, gamer):
    client = TestClient(create_app(catalog, {"gamer": gamer}))
    assert client.post("/feed", json=Device(client, "gamer", "nope").body()).status_code == 400
    assert client.post("/feed", json=Device(client, "nobody", "detoks").body()).status_code == 404

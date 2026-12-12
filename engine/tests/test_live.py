"""Teste pentru modul LIVE al site-ului public: mesajele pe cadru, regulile de tunel, CORS, istoricul
pus la loc după repornire.

    engine/.venv/bin/python -m engine.tests.test_live
"""
import asyncio
import json
import os

os.environ.setdefault("VIS_CAMERAS", "")

from engine import server  # noqa: E402
from engine.bus import Bus  # noqa: E402
from engine.history import History  # noqa: E402

SITE = "https://visualize-demo.netlify.app"
TUNNEL = [(b"cf-connecting-ip", b"203.0.113.9")]


def call(method: str, path: str, headers=None, body: bytes = b""):
    """O cerere HTTP direct prin aplicația ASGI (cu tot cu middleware). Întoarce (cod, antete, corp)."""
    out = {"status": None, "headers": {}, "body": b""}
    hs = [(b"host", b"127.0.0.1:8000")] + list(headers or [])
    if body:
        hs += [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "path": path,
             "raw_path": path.encode(), "query_string": b"", "headers": hs, "client": ("127.0.0.1", 50000),
             "server": ("127.0.0.1", 8000), "scheme": "http", "root_path": ""}
    sent = False

    async def receive():
        nonlocal sent
        if sent:
            await asyncio.sleep(3600)
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(msg):
        if msg["type"] == "http.response.start":
            out["status"] = msg["status"]
            out["headers"] = {k.decode().lower(): v.decode() for k, v in msg.get("headers", [])}
        elif msg["type"] == "http.response.body":
            out["body"] += msg.get("body", b"")

    asyncio.run(server.app(scope, receive, send))
    return out["status"], out["headers"], out["body"]


def test_tunnel_is_read_only():
    for path in ("/cameras", "/state", "/system", "/history", "/alerts", "/blur"):
        assert call("GET", path, TUNNEL)[0] == 200, path
    for path in ("/video/cam_crowd", "/frame/cam_crowd", "/zones/cam_crowd", "/ops/capture/abc", "/docs",
                 "/openapi.json"):
        assert call("GET", path, TUNNEL)[0] == 403, path
    for path, body in (("/blur", b'{"on": true}'), ("/cameras/cam_crowd/restart", b""), ("/zones/cam_crowd", b"{}")):
        assert call("POST", path, TUNNEL, body)[0] == 403, path
    # fără antetele tunelului, aceleași căi ajung la aplicație (404 = camera nu rulează, nu 403)
    assert call("GET", "/video/cam_crowd")[0] == 404
    assert call("GET", "/cameras", [(b"x-forwarded-for", b"::1")])[0] == 200          # site-ul local (Next)
    assert call("GET", "/video/cam_crowd", [(b"x-forwarded-for", b"8.8.8.8")])[0] == 403
    assert call("GET", "/video/cam_crowd", [(b"x-forwarded-proto", b"https")])[0] == 403


def test_alert_status_is_rate_limited_per_ip():
    server._writes.clear()
    ip = [(b"cf-connecting-ip", b"198.51.100.7")]
    codes = [call("POST", "/alerts/nu-exista/status", ip, b'{"status": "seen"}')[0] for _ in range(12)]
    assert codes[:10] == [404] * 10, codes          # ajung la aplicație (alerta nu există)
    assert codes[10:] == [429, 429], codes
    status, headers, _ = call("POST", "/alerts/nu-exista/status", ip, b'{"status": "seen"}')
    assert status == 429 and int(headers["retry-after"]) > 0
    other = [(b"cf-connecting-ip", b"198.51.100.8")]
    assert call("POST", "/alerts/nu-exista/status", other, b'{"status": "seen"}')[0] == 404
    assert server._write_allowed("198.51.100.7", now=10**10) == 0.0   # după un minut are voie din nou


def test_cors_only_for_the_site_and_localhost():
    ok = call("GET", "/system", [(b"origin", SITE.encode())] + TUNNEL)[1]
    assert ok.get("access-control-allow-origin") == SITE
    assert call("GET", "/system", [(b"origin", b"http://localhost:3000")])[1].get(
        "access-control-allow-origin") == "http://localhost:3000"
    for bad in (b"https://evil.example", b"https://visualize-demo.netlify.app.evil.example",
                b"http://localhost.evil.example"):
        assert "access-control-allow-origin" not in call("GET", "/system", [(b"origin", bad)])[1], bad
    refused = call("POST", "/blur", [(b"origin", SITE.encode())] + TUNNEL, b'{"on": true}')
    assert refused[0] == 403 and refused[1].get("access-control-allow-origin") == SITE


def test_ws_origin():
    assert server.ORIGIN_RE.match(SITE) and server.ORIGIN_RE.match("http://127.0.0.1:3100")
    assert not server.ORIGIN_RE.match("https://example.trycloudflare.com")
    assert server.via_tunnel({"cf-ray": "abc"}) and not server.via_tunnel({"x-forwarded-for": "192.168.1.20"})


def test_frames_go_only_to_clients_that_ask():
    async def run():
        bus = Bus()
        bus.bind_loop(asyncio.get_running_loop())
        plain, live = bus.subscribe(), bus.subscribe(frames=True)
        assert bus.wants_frames
        bus.publish_live("scene", "cam_a", {"w": 1920, "h": 1080, "zones": []})
        bus.publish_live("frame", "cam_a", {"t_clip": 1.5, "boxes": [[7, 1, 2, 3, 4]]})
        bus.publish("metric", "crowd", "cam_a", "C1", {"density": 0.2})
        await asyncio.sleep(0.05)
        got_live = [live.get_nowait()["type"] for _ in range(live.qsize())]
        got_plain = [plain.get_nowait()["type"] for _ in range(plain.qsize())]
        assert got_live == ["scene", "frame", "metric"], got_live
        assert got_plain == ["metric"], got_plain
        assert [e["type"] for e in bus.scenes()] == ["scene"]             # zonele, pentru cine se conectează
        assert all(e["module"] != "live" for e in bus.snapshot())         # cadrele nu intră în /state
        bus.unsubscribe(live)
        assert not bus.wants_frames                                       # nimeni nu ascultă: camera nu mai trimite
    asyncio.run(run())


def test_history_seed_round_trip():
    h = History()
    t0 = 1_800_000_000
    for i in range(180):
        ts = t0 + i * 2
        h.add({"type": "metric", "module": "crowd", "camera_id": "cam_c", "zone_id": "C1", "ts": ts,
               "data": {"density": 0.2 + i / 1000, "people": 30 + i % 5, "level": "green"}})
        h.add({"type": "metric", "module": "toilets", "camera_id": "cam_q", "zone_id": "Q1", "ts": ts,
               "data": {"people": 9 + i % 3, "est_wait_min": 4.0, "served_per_min": 1.8, "served_total": i // 30}})
    saved = json.loads(json.dumps(h.get(None, 60, now=t0 + 360)))
    again = History()
    assert again.seed(saved) == 12
    assert again.get(None, 60, now=t0 + 360)["cameras"] == saved["cameras"]
    assert again.seed(saved) == 0                                         # a doua oară nu dublează nimic


def main():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
        print(f"ok  {t.__name__}")
    print("toate testele au trecut")


if __name__ == "__main__":
    main()

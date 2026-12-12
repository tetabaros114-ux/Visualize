"""Teste de securitate (fără camere, fără YOLO): capturile alertelor nu pleacă pe canalele publice,
iar uneltele (/frame, /zones) răspund doar cererilor de pe acest calculator.
Rulare: engine/.venv/bin/python -m engine.tests.test_security"""
import asyncio
import base64
import json
import os

from engine.bus import MAX_CAPTURES, Bus
from engine.config import CONFIG

JPEG = b"\xff\xd8\xff\xe0 nu e o poza adevarata \xff\xd9"
DATA_URL = "data:image/jpeg;base64," + base64.b64encode(JPEG).decode()
MAC, PHONE = "172.20.10.3", "172.20.10.7"   # Mac-ul în rețea / alt aparat din aceeași rețea


def has_key(obj, key) -> bool:
    if isinstance(obj, dict):
        return key in obj or any(has_key(v, key) for v in obj.values())
    if isinstance(obj, list):
        return any(has_key(v, key) for v in obj)
    return False


def call(method, path, client="127.0.0.1", server="127.0.0.1", headers=None, body=b"", with_headers=False):
    """O cerere HTTP direct în aplicația ASGI, cu adresa clientului și a serverului alese de test
    (ca la uvicorn: `client` = adresa conexiunii TCP, `server` = adresa pe care a fost primită)."""
    from engine.server import app
    path, _, query = path.partition("?")
    hdrs = {"host": f"{server}:8000", **(headers or {})}
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method,
             "scheme": "http", "path": path, "raw_path": path.encode(), "query_string": query.encode(),
             "root_path": "", "headers": [(k.lower().encode(), v.encode()) for k, v in hdrs.items()],
             "client": (client, 50000), "server": (server, 8000)}
    sent = []

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(msg):
        sent.append(msg)

    asyncio.run(app(scope, receive, send))
    start = next(m for m in sent if m["type"] == "http.response.start")
    out = start["status"], b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")
    return (*out, {k.decode().lower(): v.decode() for k, v in start.get("headers", [])}) if with_headers else out


def test_bus_never_sends_snapshots():
    async def go():
        bus = Bus()
        bus.bind_loop(asyncio.get_running_loop())
        q = bus.subscribe()
        alert = bus.publish("alert", "safety", "cam", "R1", {"kind": "restricted", "snapshot": DATA_URL,
                                                             "more": [{"snapshot": "alta"}]})
        bus.publish("metric", "safety", "cam", "R1", {"people": 1, "snapshot": DATA_URL})
        await asyncio.sleep(0.01)
        return bus, alert, [q.get_nowait(), q.get_nowait()]

    bus, alert, on_ws = asyncio.run(go())
    for ev in [alert, *on_ws, *bus.snapshot()]:      # ce pleacă pe /ws și ce stă în /state
        assert not has_key(ev, "snapshot"), ev
    assert len(bus.snapshot()) == 1                   # metrica (alertele nu se țin în /state)
    assert bus.capture(alert["data"]["snapshot_id"]) == DATA_URL
    assert bus.capture(alert["data"]["more"][0]["snapshot_id"]) == "alta"
    assert alert["data"]["kind"] == "restricted" and on_ws[1]["data"]["people"] == 1   # restul rămâne
    assert bus.capture("nu-exista") is None


def test_bus_keeps_only_last_captures():
    bus = Bus()
    ids = [bus.publish("alert", "safety", "cam", None, {"snapshot": f"s{i}"})["data"]["snapshot_id"]
           for i in range(MAX_CAPTURES + 5)]
    assert bus.capture(ids[0]) is None and bus.capture(ids[4]) is None
    assert bus.capture(ids[5]) == "s5" and bus.capture(ids[-1]) == f"s{MAX_CAPTURES + 4}"
    assert not has_key(bus.publish("alert", "safety", "cam", None, {"snapshot": None}), "snapshot_id")


def test_state_is_public_but_has_no_snapshots():
    from engine.server import bus
    ev = bus.publish("metric", "safety", "cam_test_sec", "R1", {"snapshot": DATA_URL})
    status, body = call("GET", "/state", client=PHONE, server=MAC)
    assert status == 200
    assert not has_key(json.loads(body), "snapshot") and DATA_URL.encode() not in body
    assert ev["data"]["snapshot_id"].encode() in body


def test_capture_only_for_ops_screen():
    from engine.server import bus
    cid = bus.publish("alert", "safety", "cam_test_sec", "R1", {"snapshot": DATA_URL})["data"]["snapshot_id"]
    path = f"/ops/capture/{cid}"
    assert call("GET", path) == (200, JPEG)                                     # de pe acest calculator
    assert call("GET", path, client=PHONE, server=MAC)[0] == 403                # alt aparat din rețea
    assert call("GET", path, headers={"sec-fetch-site": "cross-site"})[0] == 403
    assert call("GET", "/ops/capture/nu-exista")[0] == 404
    old = os.environ.get("VIS_OPS_KEY")
    try:
        os.environ["VIS_OPS_KEY"] = "cheie-de-test"
        assert call("GET", path, client=PHONE, server=MAC, headers={"x-ops-key": "cheie-de-test"}) == (200, JPEG)
        assert call("GET", path, client=PHONE, server=MAC, headers={"x-ops-key": "gresita"})[0] == 403
        os.environ["VIS_OPS_KEY"] = ""                                          # fără cheie setată: antetul nu ajută
        assert call("GET", path, client=PHONE, server=MAC, headers={"x-ops-key": ""})[0] == 403
    finally:
        os.environ.pop("VIS_OPS_KEY", None)
        if old is not None:
            os.environ["VIS_OPS_KEY"] = old


def test_tools_only_from_this_computer():
    zones = "/zones/cam_crowd"
    assert call("GET", zones)[0] == 200                                         # http://localhost:8000
    assert call("GET", zones, client=MAC, server=MAC)[0] == 200                 # Mac-ul pe propriul IP din rețea
    assert call("GET", zones, headers={"origin": "http://localhost:3000", "sec-fetch-site": "same-site"})[0] == 200
    assert call("GET", zones, client=PHONE, server=MAC)[0] == 403               # alt aparat din rețea
    assert call("GET", zones, client=PHONE, server=MAC, headers={"x-forwarded-for": "127.0.0.1"})[0] == 403
    assert call("GET", zones, headers={"host": "evil.example:8000"})[0] == 403  # domeniu străin care arată spre noi
    assert call("GET", zones, headers={"origin": "https://evil.example"})[0] == 403
    assert call("GET", zones, headers={"sec-fetch-site": "cross-site"})[0] == 403
    # cadrul neblurat și scrierea în config/: refuzate înainte să se citească sau să se scrie ceva
    assert call("GET", "/frame/cam_crowd?t=26&raw=1", client=PHONE, server=MAC)[0] == 403
    target = CONFIG / "zones" / "cam_test_sec.json"
    body = json.dumps({"frame_size": [1920, 1080], "zones": [], "lines": []}).encode()
    status, _ = call("POST", "/zones/cam_test_sec", client=PHONE, server=MAC,
                     headers={"content-type": "application/json", "content-length": str(len(body))}, body=body)
    assert status == 403 and not target.exists()


def test_public_api_still_open():
    for path in ("/cameras", "/blur", "/state"):
        assert call("GET", path, client=PHONE, server=MAC)[0] == 200, path


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok ", name)

"""Teste pentru datele platformei organizatorului (fără camere, fără YOLO): istoricul pe minut,
ciclul de viață al alertelor, starea sistemului și endpoint-urile lor.
Rulare: engine/.venv/bin/python -m engine.tests.test_data"""
import json
import logging

from engine.alerts import MERGE_S, ONGOING_S, Alerts
from engine.bus import Bus
from engine.history import History
from engine.system import system_status
from engine.tests.test_security import DATA_URL, JPEG, MAC, PHONE, call, has_key

T0 = 1_797_080_400.0   # un minut întreg (multiplu de 60)


def ev(type_, module, cam, zone, ts, **data):
    return {"type": type_, "module": module, "camera_id": cam, "zone_id": zone, "ts": ts, "data": data}


def test_history_crowd_per_minute():
    h = History()
    for ts, dens, level in [(T0 + 1, 3.0, "green"), (T0 + 30, 5.0, "yellow"), (T0 + 59, 4.0, "green"),
                            (T0 + 61, 7.0, "red")]:
        h.add(ev("metric", "crowd", "cam", "C1", ts, density=dens, people=dens * 10, level=level))
    h.add(ev("metric", "booth", "cam", "S1", T0 + 5, passersby=3))       # alt modul: nu intră
    h.add(ev("status", "camera", "cam", None, T0 + 5, people=3))        # nu e metrică
    out = h.get("cam", minutes=3, now=T0 + 90)
    assert out["minutes"] == 3 and out["step_s"] == 60 and out["current"] == T0 + 60
    assert list(out["cameras"]) == ["cam"] and list(out["cameras"]["cam"]) == ["C1"]
    pts = out["cameras"]["cam"]["C1"]["points"]
    assert [p["t"] for p in pts] == [T0 - 60, T0, T0 + 60]              # de la cel mai vechi la cel mai nou
    assert pts[0] == {"t": T0 - 60, "n": 0, "density": None, "density_max": None, "people": None, "level": None}
    assert pts[1]["n"] == 3 and pts[1]["density"] == 4.0 and pts[1]["density_max"] == 5.0
    assert pts[1]["people"] == 40.0 and pts[1]["level"] == "yellow"      # cel mai rău nivel din minut
    assert pts[2]["density"] == 7.0 and pts[2]["level"] == "red"
    assert h.get("alta", now=T0 + 90)["cameras"] == {}
    assert len(h.get(None, minutes=10 ** 6, now=T0)["cameras"]["cam"]["C1"]["points"]) == h.keep


def test_history_queue_departures_and_restart():
    h = History()
    seq = [(T0 + 2, 10, 5.0, 2.0, 0), (T0 + 20, 12, 6.0, 2.0, 1), (T0 + 50, 14, 7.0, 3.0, 3),   # minutul 0: +3
           (T0 + 70, 9, 4.0, 3.0, 4),                                                           # minutul 1: +1
           (T0 + 80, 2, 1.0, 2.0, 0), (T0 + 100, 3, 1.5, 2.0, 2)]                                # repornire, apoi +2
    for ts, people, wait, rate, total in seq:
        h.add(ev("metric", "toilets", "cam", "Q1", ts, people=people, est_wait_min=wait,
                 served_per_min=rate, served_total=total))
    p0, p1 = h.get("cam", minutes=2, now=T0 + 110)["cameras"]["cam"]["Q1"]["points"]
    assert p0 == {"t": T0, "n": 3, "people": 12.0, "people_max": 14, "est_wait_min": 6.0,
                  "served_per_min": 2.33, "departures": 3}
    assert p1["departures"] == 3 and p1["people"] == round((9 + 2 + 3) / 3, 1)
    # coadă care nu numără plecări (Laziz): fără timp estimat și fără plecări
    h.add(ev("metric", "toilets", "cam", "Q2", T0 + 5, people=8, est_wait_min=None, served_per_min=None, served_total=None))
    q2 = h.get("cam", minutes=2, now=T0 + 110)["cameras"]["cam"]["Q2"]["points"][0]
    assert q2["people"] == 8.0 and q2["est_wait_min"] is None and q2["served_per_min"] is None and q2["departures"] is None


def test_history_keeps_only_last_minutes():
    h = History(keep_minutes=5)
    for i in range(12):
        h.add(ev("metric", "crowd", "cam", "C1", T0 + 60 * i, density=float(i), people=i, level="green"))
    pts = h.get("cam", minutes=60, now=T0 + 60 * 11)["cameras"]["cam"]["C1"]["points"]
    assert len(pts) == 5 and [p["density"] for p in pts] == [7.0, 8.0, 9.0, 10.0, 11.0]


def test_alert_lifecycle():
    sent = []
    al = Alerts(camera_name=lambda cid: {"cam_fall": "Toalete B"}.get(cid, cid),
                publish=lambda cam, zone, a: sent.append(a))
    al.add(ev("metric", "safety", "cam_fall", "Z1", T0, kind="fall"))            # nu e alertă
    al.add(ev("alert", "safety", "cam_fall", "Z1", T0, kind="fall", track_id=27, duration_s=7.4,
              confidence=0.81, snapshot_id="abc"))
    a = al.list(now=T0 + 1)["alerts"][0]
    assert a["severity"] == "critical" and a["severity_label"] == "Critic" and a["kind_label"] == "Cădere"
    assert a["camera_id"] == "cam_fall" and a["camera_name"] == "Toalete B" and a["zone_id"] == "Z1"
    assert a["ts"] == T0 and a["status"] == "new" and a["status_label"] == "Nouă" and not a["closed"]
    assert a["history"] == [{"status": "new", "ts": T0, "label": "Nouă"}]
    assert a["ongoing"] and a["duration_s"] == 7.4 and a["snapshot_id"] == "abc" and a["confidence"] == 0.81

    # același om, retrimis cât timp e căzut: aceeași alertă, durata crește
    al.add(ev("alert", "safety", "cam_fall", "Z1", T0 + 14, kind="fall", track_id=27, duration_s=21.4))
    rows = al.list(now=T0 + 15)["alerts"]
    assert len(rows) == 1 and rows[0]["id"] == a["id"] and rows[0]["duration_s"] == 21.4 and rows[0]["events"] == 2
    assert rows[0]["snapshot_id"] == "abc"                                          # captura rămâne
    assert not al.get(a["id"], now=T0 + 14 + ONGOING_S + 1)["ongoing"]              # nu mai vine nimic: s-a oprit

    # butoanele
    assert al.set_status("nu-exista", "seen") is None
    try:
        al.set_status(a["id"], "inventata")
        raise AssertionError("starea inventată a trecut")
    except ValueError:
        pass
    al.set_status(a["id"], "seen", now=T0 + 20)
    al.set_status(a["id"], "seen", now=T0 + 21)                                     # aceeași stare: nimic nou
    al.set_status(a["id"], "team_sent", by="Luca", now=T0 + 30)
    r = al.set_status(a["id"], "resolved", now=T0 + 90)
    assert [(h["status"], h["ts"]) for h in r["history"]] == [("new", T0), ("seen", T0 + 20), ("team_sent", T0 + 30),
                                                             ("resolved", T0 + 90)]
    assert r["history"][2]["by"] == "Luca" and r["history"][3]["label"] == "Rezolvată" and r["closed"]

    # alt om = altă alertă; aceeași cheie după pauza MERGE_S = alertă nouă
    al.add(ev("alert", "safety", "cam_fall", "Z1", T0 + 40, kind="fall", track_id=31))
    al.add(ev("alert", "safety", "cam_fall", "Z1", T0 + 14 + MERGE_S + 1, kind="fall", track_id=27))
    al.add(ev("alert", "crowd", "cam_crowd", "C1", T0 + 50, kind="agitation"))
    al.add(ev("alert", "system", "cam_x", None, T0 + 55, kind="camera_down", ended=True))
    al.add(ev("alert", "crowd", "cam_crowd", "C1", T0 + 56, kind="crowd", severity="critical"))
    al.set_status(al.list(now=T0 + 100)["alerts"][-2]["id"], "false_alarm", now=T0 + 95)   # a doua apărută
    out = al.list(now=T0 + 100)
    assert [x["kind"] for x in out["alerts"]] == ["fall", "crowd", "camera_down", "agitation", "fall", "fall"]  # noi primele
    assert out["counts"] == {
        "total": 6, "active": 4, "closed": 2,
        "by_severity": {"critical": 4, "warning": 1, "info": 1},
        "active_by_severity": {"critical": 2, "warning": 1, "info": 1},
        "by_status": {"new": 4, "seen": 0, "team_sent": 0, "resolved": 1, "false_alarm": 1}}
    assert len(al.list(active=True, now=T0 + 100)["alerts"]) == 4
    assert [x for x in out["alerts"] if x["kind"] == "camera_down"][0]["ongoing"] is False
    assert al.list(since=T0 + 60, now=T0 + 100)["counts"]["total"] == 1
    # fiecare alertă nouă și fiecare schimbare de stare au fost anunțate (pentru /ws)
    assert sum(s["status"] == "new" and s["events"] == 1 for s in sent) == 6
    assert [s["status"] for s in sent if s["id"] == a["id"]][-3:] == ["seen", "team_sent", "resolved"]


def test_alerts_through_bus_have_no_snapshots():
    bus, al = Bus(), None
    al = Alerts(publish=lambda cam, zone, a: bus.publish("alert", "alerts", cam, zone, a))
    seen = []
    bus.listen(al.add)
    bus.listen(seen.append)
    bus.listen(lambda e: 1 / 0)                                    # un ascultător stricat nu oprește nimic
    log = logging.getLogger("visualize")
    log.disabled = True                                            # eroarea lui e așteptată: n-o mai scriem
    try:
        bus.publish("alert", "safety", "cam_fall", "Z1", {"kind": "restricted", "snapshot": DATA_URL})
    finally:
        log.disabled = False
    rows = al.list()["alerts"]
    assert len(rows) == 1 and rows[0]["kind_label"] == "Zonă interzisă" and rows[0]["severity"] == "critical"
    assert bus.capture(rows[0]["snapshot_id"]) == DATA_URL         # captura se ia doar cu /ops/capture/{id}
    assert not has_key(rows, "snapshot") and not has_key(seen, "snapshot")
    assert [e["module"] for e in seen] == ["alerts", "safety"]    # anunțul alertei + evenimentul modulului
    assert bus.snapshot() == []                                    # alertele nu stau în /state


def test_restricted_zone_has_one_open_alert():
    """Clipul rulează în buclă: cât timp alerta zonei nu e închisă, intrările noi doar o actualizează."""
    captures = {"c1": DATA_URL, "c2": "data:image/jpeg;base64,AAAA"}
    sent = []
    al = Alerts(publish=lambda cam, zone, a: sent.append(a), capture=captures.get)

    def restricted(ts, event, track, dur, **more):
        al.add(ev("alert", "safety", "cam_restricted", "R1", ts, kind="restricted", event=event, track_id=track,
                  duration_s=dur, **more))

    restricted(T0, "entry", 3, 1.0, snapshot_id="c1", blurred=False, confidence=0.8)
    restricted(T0 + 2, "update", 3, 3.0)
    restricted(T0 + 4, "entry", 5, 1.0, snapshot_id="c2", blurred=False)       # al doilea om, aceeași zonă
    rows = al.list(now=T0 + 5)["alerts"]
    assert len(rows) == 1
    a = rows[0]
    assert a["entries"] == 2 and a["last_entry_ts"] == T0 + 4 and a["people_now"] == 2 and a["ongoing"]
    assert a["ts"] == T0 and a["duration_s"] == 6.0                               # de la intrarea primului om (T0 - 1)
    assert a["snapshot_url"] == f"/alerts/{a['id']}/snapshot" and a["blurred"] is False
    assert al.snapshot(a["id"]) == (JPEG, "image/jpeg", False, "cam_restricted")  # cadrul primei intrări
    assert a["snapshot_id"] == "c2"                                               # ultima captură (pentru /ops/capture)
    restricted(T0 + 8, "exit", 3, 9.0, ended=True)
    assert al.get(a["id"], now=T0 + 9)["people_now"] == 1 and al.get(a["id"], now=T0 + 9)["ongoing"]
    restricted(T0 + 10, "exit", 5, 7.0, ended=True)
    done = al.get(a["id"], now=T0 + 30)
    assert not done["ongoing"] and done["people_now"] == 0 and done["ended_ts"] == T0 + 10 and done["duration_s"] == 11.0

    # bucla următoare a clipului: aceeași alertă, altă intrare (durata e a intrării de acum)
    restricted(T0 + 21, "entry", 3, 1.0, snapshot_id="c2")
    again = al.list(now=T0 + 23)["alerts"]
    assert len(again) == 1 and again[0]["id"] == a["id"] and again[0]["entries"] == 3 and again[0]["ongoing"]
    assert again[0]["last_entry_ts"] == T0 + 21 and again[0]["duration_s"] == 3.0 and again[0]["ended_ts"] is None
    assert al.snapshot(a["id"])[0] == JPEG                                        # tot cadrul primei intrări

    # „Rezolvat”: omul care e încă în zonă nu redeschide nimic; următoarea intrare face o alertă nouă
    al.set_status(a["id"], "seen", now=T0 + 24)
    al.set_status(a["id"], "resolved", now=T0 + 25)
    restricted(T0 + 26, "update", 3, 6.0)
    restricted(T0 + 30, "exit", 3, 10.0, ended=True)
    assert len(al.list(now=T0 + 31)["alerts"]) == 1 and al.get(a["id"], now=T0 + 31)["events"] == 6
    restricted(T0 + 41, "entry", 9, 1.0, snapshot_id="c2", blurred=True)
    two = al.list(now=T0 + 42)["alerts"]
    assert [x["status"] for x in two] == ["new", "resolved"] and two[0]["id"] != a["id"]
    assert two[0]["entries"] == 1 and two[0]["blurred"] is True and al.snapshot(two[0]["id"])[2] is True
    assert al.list(now=T0 + 42)["counts"]["active"] == 1

    # „Alarmă falsă” închide la fel
    al.set_status(two[0]["id"], "false_alarm", now=T0 + 43)
    restricted(T0 + 61, "entry", 3, 1.0)
    three = al.list(now=T0 + 62)["alerts"]
    assert len(three) == 3 and three[0]["status"] == "new" and three[0]["snapshot_url"] is None
    assert al.snapshot(three[0]["id"]) is None and al.snapshot("nu-exista") is None
    # fiecare intrare a fost anunțată pe /ws (3 în prima alertă + câte una în celelalte două)
    assert len({(x["id"], x["events"]) for x in sent if x["data"].get("event") == "entry"}) == 5
    assert not has_key(sent, "snapshot") and not has_key(three, "_snapshot")

    # alt tip de alertă rămâne pe om: doi oameni căzuți = două alerte
    al.add(ev("alert", "safety", "cam_fall", "Z1", T0 + 70, kind="fall", track_id=1))
    al.add(ev("alert", "safety", "cam_fall", "Z1", T0 + 71, kind="fall", track_id=2))
    assert sum(x["kind"] == "fall" for x in al.list(now=T0 + 72)["alerts"]) == 2


def test_system_status():
    s = system_status([
        {"id": "a", "name": "A", "public_name": "Scena", "running": True, "error": None, "fps": 9.6, "fps_target": 10, "people": 4},
        {"id": "b", "name": "B", "running": True, "error": None, "fps": 5.0, "fps_target": 10},
        {"id": "c", "name": "C", "running": True, "error": "fișierul lipsește", "fps": 9.9, "fps_target": 10},
        {"id": "d", "name": "D", "running": False, "error": None, "fps": 0.0, "fps_target": 10},
        {"id": "e", "name": "E", "running": True, "error": None, "fps": 12.0, "fps_target": 10},
    ], now=T0)
    assert s["cameras_total"] == 5 and s["cameras_running"] == 3
    assert [c["load_pct"] for c in s["cameras"]] == [96, 50, None, None, 100]
    assert s["load_pct"] == 82 and s["cameras"][0]["fps"] == 9.6 and s["cameras"][2]["fps"] == 0.0
    assert system_status([])["load_pct"] is None


def test_endpoints():
    import engine.server as server

    class FakePipeline:
        cfg = {"proc_fps": 10}

        def info(self):
            return {"name": "Scena", "public_name": "Scena mare", "running": True, "error": None,
                    "proc_fps": 9.6, "people": 91}

    server.bus.publish("metric", "crowd", "cam_crowd", "C1", {"density": 0.21, "people": 38, "level": "green"})
    server.bus.publish("metric", "toilets", "cam_queue_many", "Q1",
                       {"people": 13, "est_wait_min": 6.2, "served_per_min": 1.9, "served_total": 1})
    status, body = call("GET", "/history/cam_crowd?minutes=5")
    h = json.loads(body)
    assert status == 200 and h["camera_id"] == "cam_crowd" and h["minutes"] == 5 and len(h["zones"]["C1"]["points"]) == 5
    assert h["zones"]["C1"]["module"] == "crowd" and h["zones"]["C1"]["points"][-1]["density"] == 0.21
    status, body = call("GET", "/history")
    allc = json.loads(body)["cameras"]
    assert status == 200 and allc["cam_queue_many"]["Q1"]["points"][-1]["people"] == 13.0 and len(allc["cam_crowd"]["C1"]["points"]) == 60
    assert call("GET", "/history/nu-exista")[0] == 404

    server.bus.publish("alert", "safety", "cam_fall", "Z1", {"kind": "fall", "track_id": 27, "duration_s": 7.4,
                                                             "snapshot": DATA_URL})
    status, body = call("GET", "/alerts", client="172.20.10.7", server="172.20.10.3")     # public, ca /state
    out = json.loads(body)
    assert status == 200 and out["counts"]["total"] == 1 and out["counts"]["active_by_severity"]["critical"] == 1
    a = out["alerts"][0]
    assert a["kind"] == "fall" and a["status"] == "new" and a["snapshot_id"] and not has_key(out, "snapshot")
    assert a["camera_name"] == server.CAMERAS["cam_fall"].get("public_name", server.CAMERAS["cam_fall"].get("name"))

    def post(alert_id, payload):
        return call("POST", f"/alerts/{alert_id}/status", headers={"content-type": "application/json"},
                    body=json.dumps(payload).encode())

    status, body = post(a["id"], {"status": "team_sent", "by": "Luca"})
    assert status == 200 and json.loads(body)["history"][-1]["status"] == "team_sent"
    assert post(a["id"], {"status": "gata"})[0] == 422 and post("nu-exista", {"status": "seen"})[0] == 404
    status, body = call("GET", f"/alerts/{a['id']}")
    assert status == 200 and json.loads(body)["status_label"] == "Echipă trimisă"
    assert post(a["id"], {"status": "resolved"})[0] == 200
    assert json.loads(call("GET", "/alerts?active=1")[1])["alerts"] == []
    assert json.loads(call("GET", "/alerts")[1])["counts"]["closed"] == 1

    # captura de la intrare: publică la clipurile sintetice, cu antetul X-Blurred
    server.bus.publish("alert", "safety", "cam_restricted", "R1", {"kind": "restricted", "event": "entry", "track_id": 4,
                                                                   "duration_s": 1.0, "snapshot": DATA_URL, "blurred": False})
    r = [x for x in json.loads(call("GET", "/alerts")[1])["alerts"] if x["kind"] == "restricted"][0]
    assert r["snapshot_url"] == f"/alerts/{r['id']}/snapshot" and r["blurred"] is False and r["entries"] == 1
    status, body, headers = call("GET", r["snapshot_url"], client=PHONE, server=MAC, with_headers=True)
    assert status == 200 and body == JPEG and headers["content-type"] == "image/jpeg" and headers["x-blurred"] == "false"
    assert call("GET", f"/alerts/{a['id']}/snapshot")[0] == 200 and call("GET", "/alerts/nu-exista/snapshot")[0] == 404
    # oameni reali, captură neblurată: doar ca /ops/capture (acest calculator sau cheia)
    server.bus.publish("alert", "safety", "cam_queue_demo", "Q1", {"kind": "restricted", "event": "entry", "track_id": 1,
                                                                   "snapshot": DATA_URL, "blurred": False})
    server.bus.publish("alert", "safety", "cam_queue_real", "Q1", {"kind": "restricted", "event": "entry", "track_id": 1,
                                                                   "snapshot": DATA_URL, "blurred": True})
    rows = {x["camera_id"]: x for x in json.loads(call("GET", "/alerts")[1])["alerts"]}
    raw, blurred = rows["cam_queue_demo"]["snapshot_url"], rows["cam_queue_real"]["snapshot_url"]
    assert call("GET", raw, client=PHONE, server=MAC)[0] == 403 and call("GET", raw)[0] == 200
    assert call("GET", blurred, client=PHONE, server=MAC, with_headers=True)[2]["x-blurred"] == "true"

    server.PIPELINES["cam_crowd"] = FakePipeline()
    try:
        status, body = call("GET", "/system")
    finally:
        del server.PIPELINES["cam_crowd"]
    s = json.loads(body)
    assert status == 200 and s["cameras_total"] == 1 and s["cameras_running"] == 1 and s["load_pct"] == 96
    assert s["cameras"][0] == {"id": "cam_crowd", "name": "Scena", "public_name": "Scena mare", "running": True,
                               "error": None, "fps": 9.6, "fps_target": 10.0, "load_pct": 96, "people": 91}


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok ", name)
    print("toate testele au trecut")

"""Teste pentru funcțiile din noaptea de 12–13 dec (pagina „Cazuri de utilizare”), fără YOLO:
renunțarea la coadă (toilets), căderea (safety, cu un pose fals) și valul în mulțime (crowd, pe
imagini sintetice care se mișcă).
Rulare: engine/.venv/bin/python -m engine.tests.test_cases"""
import cv2
import numpy as np

from engine.alerts import Alerts
from engine.detector import Track
from engine.geometry import ZoneSet
from engine.tracks import TrackManager

FS = (1920, 1080)


def box(x, y, w=40, h=100):
    return (x - w / 2, y - h, x + w / 2, y)


# ---------------------------------------------------------------------------- renunțarea la coadă
# coada: pătratul 100–500; linia de servire la y = 300 (plecare = în sus); intrarea în coadă pe jos, la y = 500
QUEUE_ZS = ZoneSet.from_dict({"frame_size": list(FS),
                              "zones": [{"id": "Q1", "type": "queue", "polygon": [[100, 100], [500, 100], [500, 500], [100, 500]]}],
                              "lines": [{"id": "L", "type": "service_line", "zone": "Q1", "points": [[100, 300], [500, 300]], "in_direction": "up"},
                                        {"id": "E", "type": "entry", "zone": "Q1", "points": [[100, 500], [500, 500]], "in_direction": "up"}]})


def _queue_run(ys, params=None, dt=0.2, extra_frames=20):
    """Un om cu piciorul la (300, y) în fiecare cadru. Întoarce (coada, evenimentele „queue_events”, ultima metrică)."""
    from engine.modules.toilets import ToiletsModule
    events = []
    mod = ToiletsModule("t", QUEUE_ZS, {"queue_shape": "line", "count_abandon": True, **(params or {})},
                        lambda *a: events.append(a))
    tm = TrackManager(QUEUE_ZS)
    t = 0.0
    for y in ys:
        mod.on_frame(tm.update([Track(1, box(300, y), 0.9)], t, 0, FS))
        t += dt
    for _ in range(extra_frames):
        mod.on_frame(tm.update([], t, 0, FS))
        t += dt
    own = [e[3] for e in events if e[1] == "queue_events"]
    metric = [e[3] for e in events if e[1] == "toilets" and e[0] == "metric"]
    return mod.queues["Q1"], own, metric[-1] if metric else None


WAIT = [450] * 35                       # 7 s la coadă, sub linia de servire
LEAVE = [470, 490, 510, 530, 550, 560] + [560] * 15   # iese pe la intrare și rămâne afară 3 s


def test_abandon_after_waiting_and_leaving_by_the_entrance():
    q, own, metric = _queue_run(WAIT + LEAVE)
    assert q.abandoned_total == 1 and q.served_total == 0, (q.abandoned_total, q.served_total)
    assert len(own) == 1 and own[0]["kind"] == "abandon" and own[0]["track_id"] == 1 and own[0]["waited_s"] >= 5.0, own
    assert own[0]["abandoned_total"] == 1 and own[0]["abandon_rate"] == 1.0
    assert metric["abandoned_total"] == 1 and metric["abandon_rate"] == 1.0 and metric["last_abandon"]["track_id"] == 1


def test_abandon_needs_five_seconds_in_the_queue():
    q, own, _ = _queue_run([450] * 15 + LEAVE)   # doar 3 s la coadă: a trecut pe acolo, nu a renunțat
    assert q.abandoned_total == 0 and own == []


def test_abandon_not_counted_for_a_served_person():
    q, own, _ = _queue_run(WAIT + [400, 360, 320, 280, 250, 230, 210, 200, 190, 180] + [180] * 12)   # trece linia de servire
    assert q.served_total == 1 and q.abandoned_total == 0 and own == [], (q.served_total, q.abandoned_total)


def test_abandon_cancelled_when_the_person_comes_back():
    q, own, _ = _queue_run(WAIT + [470, 490, 510, 530, 540, 520, 490, 460] + [450] * 20, extra_frames=0)   # 1 s afară, apoi înapoi
    assert q.abandoned_total == 0 and own == []


def test_abandon_is_off_by_default():
    q, own, metric = _queue_run(WAIT + LEAVE, params={"count_abandon": False})
    assert q.abandoned_total == 0 and own == []
    assert metric["abandoned_total"] is None and metric["abandon_rate"] is None and metric["last_abandon"] is None


# ---------------------------------------------------------------------------- căderea
SMALL = (640, 360)
PLAIN_ZS = ZoneSet.from_dict({"frame_size": list(SMALL), "zones": [
    {"id": "A1", "type": "area", "polygon": [[50, 50], [600, 50], [600, 350], [50, 350]]}]})


def person(cx, bottom, pose="standing"):
    """(chenar, încredere, 17 puncte) ca de la YOLO-pose. standing: 60×170 px; lying: 170×60, trunchiul orizontal;
    bending: trunchiul orizontal, dar chenarul înalt (om aplecat); sitting: trunchiul vertical, chenar pătrat."""
    kp = np.zeros((17, 3), np.float32)
    kp[:, 2] = 0.9
    if pose == "lying":
        b = (cx - 85, bottom - 60, cx + 85, bottom)
        kp[[5, 6], :2] = [cx - 40, bottom - 30]
        kp[[11, 12], :2] = [cx + 30, bottom - 28]
    elif pose == "bending":
        b = (cx - 45, bottom - 120, cx + 45, bottom)
        kp[[5, 6], :2] = [cx - 30, bottom - 100]
        kp[[11, 12], :2] = [cx + 30, bottom - 95]
    elif pose == "sitting":
        b = (cx - 45, bottom - 90, cx + 45, bottom)
        kp[[5, 6], :2] = [cx, bottom - 75]
        kp[[11, 12], :2] = [cx + 5, bottom - 25]
    else:
        b = (cx - 30, bottom - 170, cx + 30, bottom)
        kp[[5, 6], :2] = [cx, bottom - 140]
        kp[[11, 12], :2] = [cx, bottom - 85]
    return (tuple(map(float, b)), 0.8, kp)


def _fall_run(frames, dt=0.25, params=None):
    """frames: pentru fiecare cadru, lista de oameni văzuți de pose. Întoarce (alertele, modulul)."""
    from engine.modules.safety import SafetyModule
    events = []
    mod = SafetyModule("cam", PLAIN_ZS, {"fall_detect": True, "fall_seconds": 3.0, **(params or {})},
                       lambda type_, module, zone, data: events.append((type_, zone, data)))
    mod.camera_cfg = {}
    tm = TrackManager(PLAIN_ZS)
    img = np.zeros((SMALL[1], SMALL[0], 3), np.uint8)
    for i, people in enumerate(frames):
        mod._pose = lambda _image, people=people: people   # pose fals: fără model
        mod.on_frame(tm.update([], i * dt, 0, SMALL, img))
    return [d for t, _z, d in events if t == "alert" and d.get("kind") == "fall"], mod


STAND = [[person(300, 300)]] * 4          # 1 s în picioare
DOWN = [[person(300, 300, "lying")]]      # același loc, întins


def test_fall_alert_after_sudden_drop_and_three_seconds():
    al, mod = _fall_run(STAND + DOWN * 20 + STAND * 12)
    kinds = [a["event"] for a in al]
    assert kinds[0] == "entry" and kinds[-1] == "exit" and kinds.count("entry") == 1, kinds
    entry = al[0]
    assert entry["duration_s"] == 3.0 and entry["threshold_s"] == 3.0 and entry["severity"] == "critical"
    assert entry["assisted"] is False and entry["snapshot"].startswith("data:image/jpeg;base64,")
    assert al[-1]["ended"] is True and mod.falls_total == 1


def test_fall_needs_three_seconds_on_the_ground():
    al, _ = _fall_run(STAND + DOWN * 8 + STAND * 12)     # 2 s jos, apoi se ridică
    assert al == []


def test_person_already_on_the_ground_is_not_a_fall():
    al, _ = _fall_run(DOWN * 30)                         # întins de la început: nicio coborâre bruscă
    assert al == []


def test_low_postures_are_not_falls():
    al, _ = _fall_run(STAND + [[person(300, 300, "bending")]] * 24)   # aplecat: trunchi orizontal, chenar înalt
    assert al == []
    al, _ = _fall_run(STAND + [[person(300, 300, "sitting")]] * 24)   # așezat: chenar scund, trunchi vertical
    assert al == []


def test_fall_with_someone_next_to_the_person_is_assisted():
    helper = person(300, 330)                            # în picioare, la ~0,45 m de corpul întins (170 px = 1,7 m)
    al, _ = _fall_run(STAND + [[person(300, 300, "lying"), helper]] * 20)   # e lângă el din clipa căderii
    entry = next(a for a in al if a["event"] == "entry")
    assert entry["assisted"] is True and entry["severity"] == "warning", (entry["assisted"], entry["severity"])
    far = person(560, 330)                               # la ~2 m: nu ajută pe nimeni
    al, _ = _fall_run(STAND + [[person(300, 300, "lying"), far]] * 20)
    entry = next(a for a in al if a["event"] == "entry")
    assert entry["assisted"] is False and entry["severity"] == "critical"


def test_help_arriving_later_lowers_the_severity_of_the_same_alert():
    helper = person(300, 330)
    al, _ = _fall_run(STAND + DOWN * 16 + [[person(300, 300, "lying"), helper]] * 16)
    assert al[0]["event"] == "entry" and al[0]["severity"] == "critical"
    assert any(a["event"] == "update" and a["assisted"] and a["severity"] == "warning" for a in al), [a["event"] for a in al]
    # în lista de alerte rămâne un singur rând, cu gravitatea coborâtă
    alerts = Alerts()
    for i, a in enumerate(al):
        alerts.add({"type": "alert", "module": "safety", "camera_id": "cam", "zone_id": "A1", "ts": 1000.0 + i, "data": a})
    rows = alerts.list(now=1100.0)["alerts"]
    assert len(rows) == 1 and rows[0]["kind"] == "fall" and rows[0]["severity"] == "warning", len(rows)


def test_two_people_falling_next_to_each_other_are_two_alerts():
    a_down, b_stand, b_down = person(250, 300, "lying"), person(330, 310), person(330, 345, "lying")
    al, mod = _fall_run([[person(250, 300), b_stand]] * 4 + [[a_down, b_stand]] * 8 + [[a_down, b_down]] * 20)
    entries = [a for a in al if a["event"] == "entry"]
    assert len(entries) == 2 and mod.falls_total == 2, [a["event"] for a in al]
    assert entries[0]["duration_s"] == 3.0 and entries[1]["duration_s"] == 3.0   # fiecare cu ceasul lui


# ---------------------------------------------------------------------------- valul în mulțime
# zona: 400 × 200 px = 8 × 4 m (50 px pe metru); „în sus” în imagine = dinspre cameră
SURGE_ZS = ZoneSet.from_dict({"frame_size": list(SMALL), "zones": [
    {"id": "C1", "type": "crowd", "polygon": [[120, 80], [520, 80], [520, 280], [120, 280]], "area_m2": 32.0}]})
_rng = np.random.default_rng(3)
TEXTURE = cv2.GaussianBlur(_rng.integers(0, 255, (720, 1280, 3), dtype=np.uint8), (0, 0), 3)


def frame_at(dx, dy):
    """Aceeași „mulțime” (textură), mutată cu (dx, dy) pixeli."""
    x, y = int(round(320 - dx)), int(round(180 - dy))
    return np.ascontiguousarray(TEXTURE[y:y + SMALL[1], x:x + SMALL[0]])


def _surge_run(offsets, dt=0.1, params=None, zs=SURGE_ZS, loop_at=None):
    from engine.modules.crowd import CrowdModule
    events = []
    mod = CrowdModule("c", zs, {"surge_detect": True, "surge_speed": 0.2, **(params or {})},
                      lambda type_, module, zone, data: events.append((type_, zone, data)))
    mod.camera_cfg = {}
    tm = TrackManager(zs)
    for i, (dx, dy) in enumerate(offsets):
        if loop_at is not None and i == loop_at:
            mod.reset()
        ft = tm.update([], i * dt, 0, SMALL, frame_at(dx, dy))
        ft.detections = []
        mod.on_frame(ft)
    return [d for t, _z, d in events if t == "alert"], [d for t, _z, d in events if t == "metric"], mod


SWAY = [(2 * np.sin(i * 1.3), 1.5 * np.cos(i * 0.9)) for i in range(40)]     # 4 s de legănat pe loc


def test_needs_image_only_when_surge_is_on():
    from engine.modules.crowd import CrowdModule
    assert CrowdModule("c", SURGE_ZS, {}, lambda *a: None).needs_image is False
    assert CrowdModule("c", SURGE_ZS, {"surge_detect": True}, lambda *a: None).needs_image is True


def test_swaying_crowd_is_not_a_surge():
    al, metrics, _ = _surge_run(SWAY)
    assert al == [] and metrics[-1]["surge"] is False and metrics[-1]["motion"]["speed"] < 0.2, metrics[-1]


def test_sudden_common_motion_is_a_surge_with_direction():
    push = [(SWAY[-1][0] + 4 * (i + 1), SWAY[-1][1]) for i in range(15)]     # 40 px/s = 0,8 m/s spre dreapta, 1,5 s
    al, metrics, mod = _surge_run(SWAY + push + [push[-1]] * 25)
    kinds = [a["event"] for a in al]
    assert kinds[0] == "entry" and kinds[-1] == "exit" and kinds.count("entry") == kinds.count("exit") == 1, kinds
    entry = al[0]
    assert entry["kind"] == "surge" and entry["severity"] == "critical" and entry["direction"] == "dreapta", entry["direction"]
    # fluxul Farneback subestimează mișcările mari pe o textură netedă: 0,8 m/s reali ies ~0,5
    assert 0.4 <= entry["speed"] <= 1.0 and entry["coherence"] > 0.8 and entry["threshold"] == 0.2, (entry["speed"], entry["coherence"])
    assert entry["direction_deg"] in (0, 1, 2, 3, 357, 358, 359), entry["direction_deg"]
    assert entry["snapshot"].startswith("data:image/jpeg;base64,") and al[-1]["ended"] is True
    assert any(m["surge"] for m in metrics) and metrics[-1]["surge"] is False and metrics[-1]["surges_total"] == 1


def test_surge_direction_away_from_the_camera_and_place_names():
    up = [(SWAY[-1][0], SWAY[-1][1] - 4 * (i + 1)) for i in range(15)]       # în sus în imagine
    al, _, _ = _surge_run(SWAY + up)
    assert al[0]["direction"] == "fundal" and 60 <= al[0]["direction_deg"] <= 120, (al[0]["direction"], al[0]["direction_deg"])
    al, _, _ = _surge_run(SWAY + up, params={"surge_dir_names": {"away": "față", "toward": "spate"}})
    assert al[0]["direction"] == "față"


def test_short_jolt_is_not_a_surge():
    jolt = [(SWAY[-1][0] + 4 * (i + 1), SWAY[-1][1]) for i in range(3)]       # 0,3 s: sub `surge_hold_s`
    al, _, _ = _surge_run(SWAY + jolt + [jolt[-1]] * 20)
    assert al == []


def test_clip_loop_does_not_look_like_a_surge_and_closes_an_open_one():
    push = [(4 * (i + 1), 0) for i in range(20)]
    # bucla: imaginea sare înapoi cu 80 px între două cadre; fluxul pornește din nou, fără alertă nouă din săritură
    al, _, _ = _surge_run(SWAY + push + SWAY, loop_at=len(SWAY) + len(push))
    kinds = [a["event"] for a in al]
    assert kinds.count("entry") == 1 and kinds[-1] == "exit" and al[-1]["ended"] is True, kinds


def test_surge_speed_uses_the_ground_homography_of_the_zone():
    # aceeași zonă, cu colțurile în metri: 8 m lățime, dar 8 m adâncime (camera razantă: 25 px pe metru în adâncime)
    zs = ZoneSet.from_dict({"frame_size": list(SMALL), "zones": [
        {"id": "C1", "type": "crowd", "polygon": [[120, 80], [520, 80], [520, 280], [120, 280]], "area_m2": 64.0,
         "world_xy_m": [[0, 8], [8, 8], [8, 0], [0, 0]]}]})
    up = [(SWAY[-1][0], SWAY[-1][1] - 4 * (i + 1)) for i in range(15)]       # 40 px/s în sus = 1,6 m/s spre fundal
    al, _, _ = _surge_run(SWAY + up, zs=zs)
    assert al and al[0]["direction"] == "fundal" and 0.8 <= al[0]["peak_speed"] <= 2.0, [(a["direction"], a["peak_speed"]) for a in al]
    plain, _, _ = _surge_run(SWAY + up)                                       # fără omografie: aceiași pixeli = 0,8 m/s
    assert 1.7 <= al[0]["peak_speed"] / plain[0]["peak_speed"] <= 2.3, (al[0]["peak_speed"], plain[0]["peak_speed"])


def test_surge_alert_is_one_open_alert_per_zone():
    alerts = Alerts()

    def add(ts, event, **extra):
        alerts.add({"type": "alert", "module": "crowd", "camera_id": "cam_surge", "zone_id": "back_half", "ts": ts,
                    "data": {"kind": "surge", "event": event, "direction": "față-dreapta", "duration_s": 1.0, **extra}})
    add(1000.0, "entry")
    add(1003.0, "exit", ended=True)
    add(1020.0, "entry")           # bucla următoare a clipului: același rând
    rows = alerts.list(now=1021.0)["alerts"]
    assert len(rows) == 1 and rows[0]["kind"] == "surge" and rows[0]["kind_label"] == "Val în mulțime", rows
    assert rows[0]["severity"] == "critical" and rows[0]["entries"] == 2


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok ", name)

"""Teste pentru zona interzisă (modulul safety), fără YOLO: regula, capturile și fluxul fără desen.
Rulare: engine/.venv/bin/python -m engine.tests.test_safety"""
import base64

import cv2
import numpy as np

from engine.detector import Track
from engine.geometry import ZoneSet
from engine.modules.safety import SafetyModule
from engine.pipeline import blur_base, draw
from engine.tracks import TrackManager

FS = (640, 360)
ZS = ZoneSet.from_dict({"frame_size": list(FS), "zones": [
    {"id": "R1", "type": "restricted", "polygon": [[100, 100], [400, 100], [400, 300], [100, 300]]}]})
OUT, IN = 340, 200   # y în afara zonei / în zonă (x = 250)


def box(x, y):
    return (x - 15, y - 80, x + 15, y)


def run(ys, dt=0.25, params=None, cfg=None, people=None):
    """Un om (#7) cu piciorul la (250, y) în fiecare cadru; None = nevăzut. Întoarce evenimentele."""
    events = []
    tm = TrackManager(ZS)
    mod = SafetyModule("cam", ZS, params or {}, lambda type_, module, zone, data: events.append((type_, zone, data)))
    mod.camera_cfg = cfg or {}
    img = np.random.default_rng(1).integers(0, 255, (FS[1], FS[0], 3), dtype=np.uint8)
    for i, y in enumerate(ys):
        tracks = [] if y is None else [Track(7, box(250, y), 0.9)]
        for pid, py in (people or {}).items():
            tracks.append(Track(pid, box(330, py[i]), 0.8))
        mod.on_frame(tm.update(tracks, i * dt, 0, FS, img))
    return events, mod


def alerts(events):
    return [d for t, _z, d in events if t == "alert"]


def test_entry_update_exit():
    ev, mod = run([OUT] * 5 + [IN] * 14 + [OUT] * 8)   # în zonă de la 1,25 s la 4,5 s
    al = alerts(ev)
    assert [a["event"] for a in al] == ["entry", "update", "exit"], [a["event"] for a in al]
    entry, update, exit_ = al
    assert entry["kind"] == "restricted" and entry["track_id"] == update["track_id"] == exit_["track_id"] and entry["duration_s"] == 1.0
    assert entry["threshold_s"] == 1.0 and entry["people_in_zone"] == 1 and entry["blurred"] is False
    jpg = base64.b64decode(entry["snapshot"].split(",", 1)[1])
    assert entry["snapshot"].startswith("data:image/jpeg;base64,") and jpg[:2] == b"\xff\xd8"
    assert cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR).shape[:2] == (FS[1], FS[0])
    assert update["duration_s"] == 3.0 and "snapshot" not in update
    assert exit_["ended"] is True and exit_["duration_s"] >= 3.2 and exit_["people_in_zone"] == 0
    assert all(z == "R1" for _t, z, _d in ev) and mod.entries_total == 1
    metrics = [d for t, _z, d in ev if t == "metric"]
    assert max(m["people"] for m in metrics) == 1 and [entry["track_id"]] in [m["ids"] for m in metrics]
    assert metrics[-1] == {"people": 0, "ids": [], "intruders": 0, "entries_total": 1, "restricted_seconds": 1.0}


def test_passing_through_is_not_an_alert():
    ev, _ = run([OUT] * 5 + [IN] * 3 + [OUT] * 8)     # 0,5 s în zonă, sub prag
    assert alerts(ev) == []


def test_person_at_the_edge_is_not_an_alert():
    ev, _ = run([305] * 30)                            # piciorul la 5 px în afara zonei, 7 s
    assert alerts(ev) == []


def test_jitter_and_short_loss_do_not_restart_or_end_the_entry():
    # chenarul sare un cadru în afara zonei, apoi omul e pierdut două cadre: tot o singură intrare
    ev, mod = run([OUT] * 5 + [IN] * 3 + [OUT] + [IN] * 4 + [None, None] + [IN] * 6 + [OUT] * 8)
    al = alerts(ev)
    assert [a["event"] for a in al].count("entry") == 1 and [a["event"] for a in al].count("exit") == 1
    assert al[0]["event"] == "entry" and al[0]["duration_s"] == 1.0 and mod.entries_total == 1


def test_two_people_and_totals_survive_the_loop():
    ys = [OUT] * 5 + [IN] * 10 + [OUT] * 8
    ev, mod = run(ys, people={9: [OUT] * 8 + [IN] * 10 + [OUT] * 5})
    al = alerts(ev)
    assert len({a["track_id"] for a in al if a["event"] == "entry"}) == 2 and len(al) >= 4
    assert max(a["people_in_zone"] for a in al) == 2 and mod.entries_total == 2
    mod.reset()                                        # bucla clipului: totalul rămâne
    assert mod.entries_total == 2 and mod.inside == {}


def test_real_people_camera_snapshot_is_always_blurred():
    ev, _ = run([OUT] * 5 + [IN] * 8, cfg={"blur_people": "heads", "blur_on": False})
    entry = alerts(ev)[0]
    assert entry["blurred"] is True and entry["snapshot"].startswith("data:image/jpeg;base64,")
    plain = alerts(run([OUT] * 5 + [IN] * 8)[0])[0]
    assert plain["blurred"] is False and plain["snapshot"] != entry["snapshot"]


def test_threshold_comes_from_params():
    ev, _ = run([OUT] * 5 + [IN] * 14, params={"restricted_seconds": 2.5})
    assert [a["duration_s"] for a in alerts(ev) if a["event"] == "entry"] == [2.5]


def test_video_without_overlay_is_the_same_frame_without_drawing():
    img = np.random.default_rng(2).integers(0, 255, (FS[1], FS[0], 3), dtype=np.uint8)
    tm = TrackManager(ZS)
    for i in range(6):
        ft = tm.update([Track(7, box(250, IN), 0.9)], i * 0.25, 0, FS)
    det = [Track(7, box(250, IN), 0.9)]
    plain = blur_base(img, det, False)
    assert np.array_equal(plain, img) and plain is not img            # fără blur: chiar cadrul, neatins
    drawn = draw(img, ft, det, ft.zones)
    assert np.array_equal(draw(img, ft, det, ft.zones, base=plain.copy()), drawn)   # desenul e același ca înainte
    assert not np.array_equal(drawn, img) and np.array_equal(plain, img)
    blurred = blur_base(img, det, "heads")                              # cu „Blur” pornit rămâne blurat și fără desen
    assert not np.array_equal(blurred, img)
    assert np.array_equal(draw(img, ft, det, ft.zones, "heads", base=blurred.copy()), draw(img, ft, det, ft.zones, "heads"))


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok ", name)
    print("toate testele au trecut")

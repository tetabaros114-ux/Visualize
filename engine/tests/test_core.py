"""Teste mici pentru geometrie și track-uri (fără YOLO).
Rulare: engine/.venv/bin/python -m engine.tests.test_core"""
from engine.detector import Track
from engine.geometry import ZoneSet, point_in_polygon
from engine.tracks import TrackManager

FS = (1920, 1080)
ZS = ZoneSet.from_dict({"frame_size": [1920, 1080],
                        "zones": [{"id": "Q1", "type": "queue", "polygon": [[100, 100], [500, 100], [500, 500], [100, 500]]}],
                        "lines": [{"id": "L", "type": "service_line", "points": [[100, 300], [500, 300]], "in_direction": "up"}]})


def box(x, y):
    return (x - 20, y - 100, x + 20, y)


def test_point_in_polygon():
    poly = ZS.zones[0].polygon
    assert point_in_polygon((200, 200), poly) and not point_in_polygon((600, 200), poly)


def test_crossing_with_jitter_counts_once():
    tm = TrackManager(ZS)
    cr = []
    for i, y in enumerate([400, 380, 360, 340, 320, 305, 298, 303, 296, 290, 270, 250, 230]):
        ft = tm.update([Track(7, box(300, y), 0.9)], i * 0.2, 0, FS)
        cr += [(c.line_id, c.direction) for _, c in ft.crossings]
    assert cr == [("L", 1)], cr


def test_crossing_before_confirmation_is_reported_later():
    tm = TrackManager(ZS)
    cr = []
    for i, y in enumerate([330, 320, 280, 270, 260, 250, 240]):  # trece la 0,2 s, confirmat la 1,0 s
        ft = tm.update([Track(3, box(300, y), 0.9)], i * 0.2, 0, FS)
        cr += [(c.line_id, c.direction, round(c.t, 1)) for _, c in ft.crossings]
    assert cr == [("L", 1, 0.4)], cr


def test_opposite_direction():
    tm = TrackManager(ZS)
    cr = []
    for i, y in enumerate([250, 260, 270, 280, 290, 320, 340, 360, 380]):
        ft = tm.update([Track(4, box(300, y), 0.9)], i * 0.2, 0, FS)
        cr += [c.direction for _, c in ft.crossings]
    assert cr == [-1], cr


def test_short_bounce_is_not_a_crossing():
    tm = TrackManager(ZS)
    cr = []
    # trece în sus, apoi chenarul sare 0,2 s înapoi sub linie și revine
    for i, y in enumerate([360, 350, 340, 330, 320, 280, 270, 260, 320, 260, 250, 240, 230, 220]):
        ft = tm.update([Track(6, box(300, y), 0.9)], i * 0.2, 0, FS)
        cr += [c.direction for _, c in ft.crossings]
    assert cr == [1], cr


def test_stitching():
    tm = TrackManager(ZS)
    for i in range(8):
        ft = tm.update([Track(1, box(200, 200 + i), 0.9)], i * 0.2, 0, FS)
    pid = ft.people[0].id
    tm.update([], 1.8, 0, FS)
    ft = tm.update([Track(99, box(215, 215), 0.9)], 2.1, 0, FS)
    assert ft.people[0].id == pid and ft.stitched == 1
    # prea departe → om nou
    ft = tm.update([Track(99, box(215, 215), 0.9), Track(100, box(400, 215), 0.9)], 2.3, 0, FS)
    assert len({p.id for p in ft.people + ft.tentative}) == 2


def test_short_tracks_hidden():
    tm = TrackManager(ZS)
    ft = tm.update([Track(5, box(200, 200), 0.9)], 0, 0, FS)
    assert not ft.people and len(ft.tentative) == 1


def test_zone_enter_exit_and_scaling():
    tm = TrackManager(ZS)
    ent, ext = [], []
    for i, x in enumerate([50, 60, 70, 80, 90, 95, 150, 200, 250, 600, 650]):
        ft = tm.update([Track(8, box(x, 200), 0.9)], i * 0.25, 0, FS)
        ent += [z for _, z in ft.entered]
        ext += [(z, round(s, 2)) for _, z, s in ft.exited]
    assert ent == ["Q1"] and ext == [("Q1", 0.75)], (ent, ext)
    half = ZS.scaled_to(960, 540)
    assert half.zones[0].polygon[1] == (250.0, 50.0)



def _toilets_run(ys, x=300, dt=0.2, extra_frames=15):
    from engine.modules.toilets import ToiletsModule
    events = []
    mod = ToiletsModule("t", ZS, {"queue_shape": "line"}, lambda *a: events.append(a))
    tm = TrackManager(ZS)
    t = 0.0
    for y in ys:
        mod.on_frame(tm.update([Track(1, box(x, y), 0.9)], t, 0, FS))
        t += dt
    for _ in range(extra_frames):  # omul dispare; trece timpul
        mod.on_frame(tm.update([], t, 0, FS))
        t += dt
    return mod.queues["Q1"].served_total


def test_toilets_departure_counted_once():
    # stă la coadă (sub linie), trece în sus și rămâne acolo
    assert _toilets_run([400, 390, 380, 370, 360, 350, 340, 320, 280, 260, 250, 240, 230, 220, 210, 200, 190]) == 1


def test_toilets_cross_and_return_not_counted():
    assert _toilets_run([400, 390, 380, 370, 360, 350, 320, 280, 270, 300, 330, 350, 360, 370, 380, 390]) == 0



ZB = ZoneSet.from_dict({"frame_size": [1920, 1080], "zones": [
    {"id": "corridor", "type": "corridor", "polygon": [[0, 600], [1920, 600], [1920, 800], [0, 800]]},
    {"id": "front", "type": "front", "polygon": [[800, 400], [1200, 400], [1200, 600], [800, 600]]},
    {"id": "inside", "type": "inside", "polygon": [[800, 200], [1200, 200], [1200, 400], [800, 400]]}]})


def _booth_run(path, dt=0.2):
    from engine.modules.booth import BoothModule
    mod = BoothModule("b", ZB, {}, lambda *a: None)
    tm = TrackManager(ZB)
    t = 0.0
    for x, y in path:
        mod.on_frame(tm.update([Track(1, box(x, y), 0.9)], t, 1000.0 + t, FS))
        t += dt
    for _ in range(10):
        mod.on_frame(tm.update([], t, 1000.0 + t, FS))
        t += dt
    return mod.totals


def test_booth_walker_is_only_passerby():
    tot = _booth_run([(100 + 60 * i, 700) for i in range(28)])
    assert (tot["passersby"], tot["stopped"], tot["entered"]) == (1, 0, 0), tot


def test_booth_stop_with_jitter():
    walk = [(400 + 60 * i, 700) for i in range(10)]
    stand = [(1000 + (3 if i % 2 else -3), 500 + (2 if i % 3 else -2)) for i in range(30)]  # 6 s
    tot = _booth_run(walk + stand + [(1000 + 60 * i, 700) for i in range(10)])
    assert (tot["passersby"], tot["stopped"], tot["entered"]) == (1, 1, 0), tot


def test_booth_entry_counts_as_stop_in_funnel():
    tot = _booth_run([(1000, 700)] * 5 + [(1000, 300)] * 15)  # 3 s în stand
    assert (tot["stopped"], tot["entered"], tot["direct_entries"]) == (1, 1, 1), tot


def test_toilets_totals_survive_loop():
    from engine.modules.toilets import ToiletsModule
    mod = ToiletsModule("t", ZS, {"queue_shape": "line"}, lambda *a: None)
    tm = TrackManager(ZS)
    t = 0.0
    for y in [400, 390, 380, 370, 360, 350, 340, 320, 280, 260, 250, 240, 230, 220, 210, 200, 190]:
        mod.on_frame(tm.update([Track(1, box(300, y), 0.9)], t, 0, FS))
        t += 0.2
    for _ in range(15):
        mod.on_frame(tm.update([], t, 0, FS))
        t += 0.2
    assert mod.queues["Q1"].served_total == 1
    mod.reset()  # buclă nouă
    assert mod.queues["Q1"].served_total == 1 and not mod.queues["Q1"].served_ids


def test_toilets_duplicate_departure_merged():
    from engine.modules.toilets import ToiletsModule
    mod = ToiletsModule("t", ZS, {"queue_shape": "line"}, lambda *a: None)
    tm = TrackManager(ZS)
    t = 0.0
    ys = [400, 390, 380, 370, 360, 350, 340, 320, 280, 260, 250, 240, 230, 220, 210, 200, 190]
    for y in ys:  # om 1 și „om 2” (același om, track dublat la 30 px) trec împreună
        mod.on_frame(tm.update([Track(1, box(300, y), 0.9), Track(2, box(330, y + 5), 0.9)], t, 0, FS))
        t += 0.2
    for _ in range(15):
        mod.on_frame(tm.update([], t, 0, FS))
        t += 0.2
    q = mod.queues["Q1"]
    assert (q.served_total, q.duplicates) == (1, 1), (q.served_total, q.duplicates)


def _cluster_run(path, extra_empty=0, dt=0.2, params=None, events=None):
    """path: listă de (x, y) sau None (omul nu se vede). Zona Q1 = [100..500] × [100..500]."""
    from engine.modules.toilets import ToiletsModule
    emit = (lambda *a: events.append(a)) if events is not None else (lambda *a: None)
    mod = ToiletsModule("t", ZS, {"queue_shape": "cluster", **(params or {})}, emit)
    tm = TrackManager(ZS)
    t = 0.0
    for pt in list(path) + [None] * extra_empty:
        mod.on_frame(tm.update([Track(1, box(*pt), 0.9)] if pt else [], t, 0, FS))
        t += dt
    return mod.queues["Q1"].served_total


def test_cluster_exit_and_stay_out_counts():
    wait = [(300, 400)] * 15                      # 3 s la coadă
    out = [(300 + 40 * i, 400) for i in range(1, 11)] + [(700, 400)] * 30  # iese și stă 6 s afară
    assert _cluster_run(wait + out) == 1


def test_cluster_short_exit_and_return_not_counted():
    wait = [(300, 400)] * 15
    edge = [(520, 400)] * 10 + [(480, 400)] * 30  # 2 s în afara marginii, apoi înapoi
    assert _cluster_run(wait + edge) == 0


def test_cluster_lost_inside_zone_not_counted():
    assert _cluster_run([(300, 400)] * 20, extra_empty=40) == 0


def test_toilets_people_memory():
    from engine.modules.toilets import ToiletsModule

    def run(path, params, dt=0.2):
        """path: câte o listă de (id, x, y) pe cadru. Întoarce `people_memory` la fiecare cadru."""
        out = []
        mod = ToiletsModule("t", ZS, {"queue_shape": "cluster", "every_s": 0.0, **params},
                            lambda *a: out.append(a[-1]["people_memory"]))
        tm = TrackManager(ZS)
        for i, dets in enumerate(path):
            mod.on_frame(tm.update([Track(k, box(x, y), 0.9) for k, x, y in dets], i * dt, 0, FS))
        return out

    both = [[(1, 200, 400), (2, 400, 400)]] * 10          # 2 s: doi oameni la coadă
    hidden = [[(1, 200, 400)]] * 20                       # omul 2 e acoperit 4 s (YOLO nu-l mai vede)
    mem = run(both + hidden, {"people_memory_s": 3.0})
    assert mem[len(both) + 9] == 2, mem                   # după 2 s încă se numără
    assert mem[-1] == 1, mem                              # după 4 s a ieșit din memorie
    assert set(run(both + hidden, {})) == {None}          # implicit e oprită
    leaves = [[(1, 200, 400), (2, 400 + 40 * i, 400)] for i in range(1, 6)]   # omul 2 iese din zonă, la vedere
    assert run(both + leaves, {"people_memory_s": 3.0})[-1] == 1              # văzut afară: nu mai e ținut minte


# zona Q1 = [100..500] × [100..500]; zona exclude X1 lipită de ea, la dreapta
ZX = ZoneSet.from_dict({"frame_size": [1920, 1080], "zones": [
    {"id": "Q1", "type": "queue", "polygon": [[100, 100], [500, 100], [500, 500], [100, 500]]},
    {"id": "X1", "type": "exclude", "polygon": [[500, 100], [900, 100], [900, 500], [500, 500]]}]})


def test_cluster_lost_after_exit_is_optional():
    wait = [(300, 400)] * 15                      # 3 s la coadă
    out = [(300 + 40 * i, 400) for i in range(1, 9)]  # iese din zonă, apoi tracker-ul îl pierde
    assert _cluster_run(wait + out, extra_empty=40) == 1
    assert _cluster_run(wait + out, extra_empty=40, params={"count_lost_after_exit": False}) == 0


def test_toilets_without_departures_shows_only_people():
    wait = [(300, 400)] * 15
    out = [(300 + 40 * i, 400) for i in range(1, 11)] + [(700, 400)] * 30
    events = []
    assert _cluster_run(wait + out, params={"count_departures": False}, events=events) == 0
    data = events[-1][-1]
    assert data["est_wait_min"] is None and data["served_per_min"] is None and data["rate_source"] == "off", data
    assert data["at_least"] is True and "people" in data


def test_exclude_zone_hides_person_from_modules():
    tm = TrackManager(ZX)
    t, ft = 0.0, None
    for _ in range(10):  # 2 s în coadă
        ft = tm.update([Track(1, box(300, 400), 0.9)], t, 0, FS)
        t += 0.2
    assert [p.id for p in ft.people] == [1] and ft.people[0].zones == {"Q1"}
    ft = tm.update([Track(1, box(700, 400), 0.9)], t, 0, FS)  # pășește în zona exclude
    assert ft.people == [] and [p.hidden for p in ft.ignored] == ["X1"]
    assert [(p.id, z) for p, z, _ in ft.exited] == [(1, "Q1")] and ft.ended == []  # ieșire reală, nu pierdut
    ft = tm.update([Track(1, box(300, 400), 0.9)], t + 0.2, 0, FS)  # se întoarce: același om
    assert [p.id for p in ft.people] == [1] and [(p.id, z) for p, z in ft.entered] == [(1, "Q1")]


def test_exclude_by_box_center():
    # picioarele în afara zonei exclude, dar centrul chenarului în ea (om aplecat peste tejghea)
    zs = ZoneSet.from_dict({"frame_size": [1920, 1080], "zones": [
        {"id": "X1", "type": "exclude", "polygon": [[200, 300], [400, 300], [400, 380], [200, 380]]}]})
    assert zs.excluded_by((280, 300, 320, 400)) == "X1"      # centrul (300, 350) e în zonă
    assert zs.excluded_by((280, 290, 320, 370)) == "X1"      # piciorul (300, 370) e în zonă
    assert zs.excluded_by((280, 400, 320, 500)) is None


def test_cluster_exit_into_exclude_counts_after_hold():
    from engine.modules.toilets import ToiletsModule

    def run(seconds_in_exclude, come_back):
        mod = ToiletsModule("t", ZX, {"queue_shape": "cluster"}, lambda *a: None)
        tm = TrackManager(ZX)
        t = 0.0
        path = [(300, 400)] * 15 + [(700, 400)] * int(seconds_in_exclude / 0.2) + ([(300, 400)] * 30 if come_back else [])
        for pt in path:
            mod.on_frame(tm.update([Track(1, box(*pt), 0.9)], t, 0, FS))
            t += 0.2
        return mod.queues["Q1"].served_total

    assert run(6, come_back=False) == 1   # a plecat din coadă la tejghea și a rămas acolo
    assert run(2, come_back=True) == 0    # a stat 2 s la tejghea și s-a întors la coadă


def test_blur_heads_strong_on_head_light_elsewhere():
    import numpy as np
    from engine.pipeline import blur_heads
    rng = np.random.default_rng(0)
    img = rng.integers(0, 256, (540, 960, 3), dtype=np.uint8)   # zgomot: orice blur îi scade dispersia
    b = (400, 100, 520, 500)                                     # om în picioare
    out = blur_heads(img, [b], light_sigma=0.0035, head_frac=0.30)
    head = out[110:210, 410:510].std()      # în primele 30% din chenar
    body = out[320:480, 410:510].std()      # restul chenarului: doar blurul ușor
    far = out[320:480, 700:900].std()
    assert head < 0.35 * body, (head, body)
    assert abs(body - far) < 0.15 * far and far < 0.6 * img.std(), (body, far, img.std())
    assert out.shape == img.shape and out.dtype == np.uint8


def test_ground_area_of_known_rectangle():
    from engine.geometry import ground_area_m2
    g = {"horizon_y": 0, "px_per_m_slope": 0.1, "depth_m_px": 1000}
    # la sol: X între 0 și 5 m, adâncime între 5 și 10 m → 25 m² (în imagine e un trapez)
    assert abs(ground_area_m2([(0, 100), (50, 100), (100, 200), (0, 200)], g) - 25.0) < 1e-6
    try:
        ground_area_m2([(0, -5), (50, 100), (100, 200)], g)   # un colț deasupra orizontului
        raise AssertionError("trebuia ValueError")
    except ValueError:
        pass


CROWD_ZS = ZoneSet.from_dict({"frame_size": [1920, 1080], "zones": [
    {"id": "C1", "type": "crowd", "polygon": [[100, 100], [500, 100], [500, 500], [100, 500]], "area_m2": 2.0},
    {"id": "X1", "type": "exclude", "polygon": [[400, 400], [500, 400], [500, 500], [400, 500]]}]})


def _crowd_run(counts, params=None, dt=0.5, boxes=None):
    """counts: câți oameni sunt în zonă la fiecare cadru. Întoarce (modulul, evenimentele)."""
    from engine.modules.crowd import CrowdModule
    events = []
    mod = CrowdModule("c", CROWD_ZS, params or {}, lambda *a: events.append(a))
    tm = TrackManager(CROWD_ZS)
    t = 0.0
    for n in counts:
        ft = tm.update([], t, 0, FS)
        ft.detections = boxes if boxes is not None else [Track(None, box(120 + 20 * i, 300), 0.5) for i in range(n)]
        mod.on_frame(ft)
        t += dt
    return mod, events


def test_crowd_density_levels_and_smoothing():
    _, ev = _crowd_run([3] * 8)                    # 3 oameni / 2 m² = 1,5/m²
    d = ev[-1][-1]
    assert (d["people"], d["density"], d["level"], d["at_least"]) == (3, 1.5, "green", True), d
    assert d["agitation"] is None and d["agitated"] is False
    assert _crowd_run([9] * 8)[1][-1][-1]["level"] == "yellow"      # 4,5/m²
    assert _crowd_run([13] * 8)[1][-1][-1]["level"] == "red"        # 6,5/m²
    assert _crowd_run([9] * 8, {"density_yellow": 5.0})[1][-1][-1]["level"] == "green"  # praguri din params
    # un vârf de un cadru nu schimbă nivelul: media pe 3 s (7 cadre la 0,5 s)
    d = _crowd_run([3] * 8 + [13])[1][-1][-1]
    assert d["level"] == "green" and d["people_now"] == 13 and 2.0 < d["density"] < 2.5, d


def test_crowd_ignores_excluded_and_outside():
    inside, excluded, outside = box(300, 300), box(450, 450), box(800, 300)
    dets = [Track(None, b, 0.5) for b in (inside, excluded, outside)]
    assert _crowd_run([0] * 3, boxes=dets)[1][-1][-1]["people"] == 1


def test_crowd_foot_from_head():
    # om din care se vede doar bustul: chenarul se termină deasupra zonei, picioarele reale sunt în ea
    bust = [Track(None, (280, 20, 320, 80), 0.5)]
    assert _crowd_run([0] * 3, boxes=bust)[1][-1][-1]["people"] == 0
    p = {"foot_from_head": {"horizon_y": -800, "height_ratio": 0.175}}   # 0,175 × (y + 800) px înălțime
    mod, ev = _crowd_run([0] * 3, p, boxes=bust)
    assert ev[-1][-1]["people"] == 1
    gx, gy = mod.ground_point((280, 20, 320, 80), 1080)
    assert gx == 300 and abs(gy - (20 + 0.175 * (gy + 800))) < 1e-6      # cap + înălțimea la rândul picioarelor
    assert mod.ground_point((280, 20, 320, 400), 1080)[1] == 400          # chenar întreg: rămâne josul lui


def test_crowd_stale_detections_do_not_add_samples():
    from engine.modules.crowd import CrowdModule
    mod = CrowdModule("c", CROWD_ZS, {}, lambda *a: None)
    tm = TrackManager(CROWD_ZS)
    for i in range(6):
        ft = tm.update([], i * 0.1, 0, FS)
        ft.detections, ft.detections_fresh = [Track(None, box(300, 300), 0.5)], i % 3 == 0
        mod.on_frame(ft)
    assert len(mod.state["C1"]["samples"]) == 2


def test_merge_tiled_detections():
    from engine.detector import merge_tiled
    whole = ((100, 100, 200, 400), 0.9, 0, False)
    same_other_tile = ((102, 101, 199, 398), 0.6, 1, False)       # același om, din altă trecere
    cut_inside = ((100, 100, 200, 250), 0.5, 2, True)             # jumătate de om, tăiat de marginea bucății
    neighbour = ((150, 110, 250, 410), 0.8, 0, False)             # alt om, suprapus, din aceeași trecere
    out = merge_tiled([whole, same_other_tile, cut_inside, neighbour])
    assert sorted(b for b, _ in out) == [(100, 100, 200, 400), (150, 110, 250, 410)], out
    # doi oameni tăiați de aceeași margine, văzuți pe jumătate din fiecare bucată → unul singur, chenarele unite
    halves = merge_tiled([((500, 100, 560, 400), 0.7, 1, True), ((540, 100, 600, 400), 0.6, 2, True)])
    assert halves == [((500, 100, 600, 400), 0.7)], halves


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok ", name)

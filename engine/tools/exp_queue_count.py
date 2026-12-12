"""Experiment: o numărătoare mai bună a oamenilor care așteaptă la Laziz (cam_queue_real, zona Q1).

    engine/.venv/bin/python -m engine.tools.exp_queue_count [--moments N] [--json rezultat.json]
    engine/.venv/bin/python -m engine.tools.exp_queue_count --verify     # ce e acum în config, prin motor

Referința: numărătoarea de mână a lui Luca din data/ground_truth.json (620–825 s, câte un moment la
10 s = 21 de momente, 14–17 oameni). Scriptul NU schimbă nimic în motor: citește filmarea brută,
rulează variantele una lângă alta pe aceleași cadre și tipărește un tabel.

Variante:
  A) actual: yolo26s, imgsz 960, conf 0,25, ByteTrack + TrackManager (oameni confirmați în Q1);
  B) memorie scurtă: un om văzut în Q1 în ultimele 2 s / 3 s se numără în continuare, chiar dacă
     YOLO l-a pierdut în cadrul curent (dispare din memorie dacă e văzut în afara zonei);
     „+dedup” = un om nou apărut la < 60 px de unul ținut din memorie îl înlocuiește (track rupt);
  C) conf 0,10 și 0,15 cu imgsz 1280 (plus conf 0,25 la 1280, ca să se vadă ce aduce doar imgsz);
  D) cadrele 4K din .MOV, pe bucăți 2×2 și 3×2 + cadrul întreg, cu yolo26s (fără tracker: se
     numără detecțiile din Q1; memoria e pe poziție, nu pe ID);
  E) yolo26m.pt, imgsz 1280 (se descarcă prin ultralytics în models/, dacă lipsește);
  „brut” = detecțiile din Q1 fără tracker (yolo26s, imgsz 1280), la conf 0,10 / 0,15 / 0,25.

Cum se măsoară: pentru fiecare moment T al lui Luca se procesează cadrele din [T − 5 s, T + 0,5 s]
(o cameră nou pornită: 1 s până la confirmare, 3 s de memorie, 1 s rezervă), la ~8 cadre/s, cât are
camera acum în engine-ul încărcat; variantele fără tracker pornesc de la T − 3,5 s. Numărul variantei la
T = media pe cadrele din [T − 0,5, T + 0,5]. Eroare = |număr − Luca|; acuratețe = 1 − eroarea medie
/ media lui Luca. Cadre/s = 1000 / timpul mediu al detectorului pe cadru, măsurat aici (dacă
engine-ul live rulează în paralel pe același GPU, cifrele ies mai mici decât ar fi singure).
Zonele (Q1 + exclude) vin din config/zones/cam_queue_real.json.

`--verify`: rulează camera așa cum e acum în config (cameras.json + fișierul de zone), cu același
Processor ca serverul, continuu pe tot intervalul (de la 610 s), și compară cifra afișată
(`people` din evenimentul toilets, media pe ±0,5 s în jurul fiecărui moment) cu Luca. Cadre/s:
doar procesarea (detector + tracker + module) și, separat, cu tot cu decodarea filmării 4K.
"""
import argparse
import json
import time
from pathlib import Path

import cv2
import numpy as np

from ..config import ROOT, load_cameras, load_zones, resolve_source
from ..detector import PersonTracker, TiledPersonDetector
from ..geometry import ZoneSet
from ..tracks import TrackManager

CAM, ZONE = "cam_queue_real", "Q1"
LEAD_S, TAIL_S, HALF_S = 5.0, 0.5, 0.5   # fereastra procesată în jurul fiecărui moment; media pe ±0,5 s
RAW_LEAD_S = 3.5                          # variantele fără tracker nu au nevoie de secunda de confirmare
MEMS = (2.0, 3.0)
DEDUP_PX = 60.0                           # la 1920 px lățime


def luca_moments(path: Path) -> list[tuple[float, int]]:
    """(secunda, oameni numărați de mână), câte un moment la 10 s din fiecare interval."""
    rows = json.loads(path.read_text())[CAM]["people_waiting"]
    out = []
    for r in rows:
        t = float(r["from_s"])
        while t <= float(r["to_s"]) + 1e-6:
            out.append((t, int(r["people"])))
            t += 10.0
    return out


class Timer:
    def __init__(self):
        self.ms: list[float] = []

    def run(self, fn, *a):
        t0 = time.perf_counter()
        r = fn(*a)
        self.ms.append(1000 * (time.perf_counter() - t0))
        return r

    @property
    def mean_ms(self) -> float:
        v = self.ms[5:] or self.ms    # primele apeluri includ încălzirea modelului
        return float(np.mean(v))


class Tracked:
    """Calea motorului: YOLO + ByteTrack (PersonTracker) → TrackManager → oameni confirmați în Q1."""

    def __init__(self, name, model, imgsz, conf, zones: ZoneSet):
        self.name, self.det, self.timer = name, PersonTracker(model, imgsz, conf), Timer()
        self.zones, self.tm = zones, TrackManager(zones, zones.params)
        self.gen = None

    def step(self, img, t, gen) -> dict[str, float]:
        if gen != self.gen:
            self.gen = gen
            self.tm.reset()
            self.mem: dict[int, tuple] = {}     # om → (ultima dată văzut în Q1, poziția)
            self.memd: dict[int, tuple] = {}    # la fel, cu dedup
        dets = self.timer.run(self.det, img, gen)
        ft = self.tm.update(dets, t, t, (img.shape[1], img.shape[0]), None, gen)
        in_zone = {p.id: p.foot for p in ft.people if ZONE in p.zones}
        seen = {p.id for p in ft.people} | {p.id for p in ft.tentative} | {p.id for p in ft.ignored}
        r = DEDUP_PX * img.shape[1] / 1920.0
        for mem, dedup in ((self.mem, False), (self.memd, True)):
            for pid in [k for k in mem if (k in seen and k not in in_zone) or t - mem[k][0] > max(MEMS)]:
                del mem[pid]                    # văzut acum în afara zonei / prea vechi
            for pid, foot in in_zone.items():
                if dedup and pid not in mem:    # om nou: înlocuiește un om ținut din memorie, foarte aproape
                    near = [(np.hypot(foot[0] - f[0], foot[1] - f[1]), k) for k, (tl, f) in mem.items()
                            if tl < t and k not in in_zone]
                    near = [x for x in near if x[0] < r]
                    if near:
                        del mem[min(near)[1]]
                mem[pid] = (t, foot)
        out = {"": float(len(in_zone))}
        for n in MEMS:
            out[f" + memorie {n:.0f} s"] = float(sum(1 for tl, _ in self.mem.values() if t - tl <= n))
            out[f" + memorie {n:.0f} s + dedup"] = float(sum(1 for tl, _ in self.memd.values() if t - tl <= n))
        return out


class Raw:
    """Fără tracker: detecțiile cu picioarele în Q1 (fără cele din exclude). Memoria e pe poziție:
    un punct ținut minte rămâne numărat N secunde dacă nicio detecție nu mai apare lângă el."""

    def __init__(self, name, detector, zones: ZoneSet, thresholds=(None,)):
        self.name, self.det, self.timer, self.zones = name, detector, Timer(), zones
        self.thresholds = thresholds
        self.gen = None

    def step(self, img, t, gen) -> dict[str, float]:
        if gen != self.gen:
            self.gen = gen
            self.mem = {thr: [] for thr in self.thresholds}   # prag → listă de [x, y, ultima dată]
        w, h = img.shape[1], img.shape[0]
        zs = self.zones.scaled_to(w, h)
        zone = next(z for z in zs.zones if z.id == ZONE)
        dets = self.timer.run(self.det, img, gen)
        r = DEDUP_PX * w / 1920.0
        out = {}
        for thr in self.thresholds:
            tag = "" if thr is None else f", conf {thr:.2f}".replace(".", ",")
            pts = [(d.foot, zone.contains(d.foot) and not zs.excluded_by(d.box))
                   for d in dets if thr is None or d.conf >= thr]
            mem = self.mem[thr]
            pairs = sorted((np.hypot(p[0] - m[0], p[1] - m[1]), i, j)
                           for i, (p, _) in enumerate(pts) for j, m in enumerate(mem))
            used_p, used_m, drop = set(), set(), set()
            for dist, i, j in pairs:
                if dist >= r:
                    break
                if i in used_p or j in used_m:
                    continue
                used_p.add(i)
                used_m.add(j)
                if pts[i][1]:
                    mem[j][:] = [pts[i][0][0], pts[i][0][1], t]
                else:
                    drop.add(j)                 # omul ținut minte e văzut acum în afara zonei
            mem[:] = [m for j, m in enumerate(mem) if j not in drop and t - m[2] <= max(MEMS)]
            mem.extend([p[0], p[1], t] for i, (p, inside) in enumerate(pts) if inside and i not in used_p)
            out[tag] = float(sum(1 for _, inside in pts if inside))
            for n in MEMS:
                out[f"{tag} + memorie {n:.0f} s (pe poziție)"] = float(sum(1 for m in mem if t - m[2] <= n))
        return out


def verify(lead_s: float = 10.0, out: str | None = None):
    import engine.pipeline as P
    from .run_clip import run

    truth = luca_moments(ROOT / "data" / "ground_truth.json")
    cfg = load_cameras()[CAM]
    params = ZoneSet.from_dict(load_zones(cfg.get("zones") or CAM), CAM).params
    setup = {"model": cfg["model"], "imgsz": cfg["imgsz"], "conf": cfg["conf"], "proc_fps": cfg["proc_fps"],
             "people_memory_s": params.get("people_memory_s", 0.0), "people_smooth_s": params.get("people_smooth_s", 2.0)}
    print("config:", json.dumps(setup, ensure_ascii=False))
    timer, orig = Timer(), P.Processor.process
    P.Processor.process = lambda self, *a, **k: timer.run(lambda: orig(self, *a, **k))
    try:
        r = run(CAM, start=truth[0][0] - lead_s, end=truth[-1][0] + 1.0)
    finally:
        P.Processor.process = orig
    ev = [e for e in r["events"] if e["module"] == "toilets" and e["zone_id"] == ZONE]
    t = np.array([e["t"] for e in ev])
    real = np.array([n for _, n in truth], float)
    rows = {}
    for key, label in (("people_yolo", "YOLO în cadrul curent"), ("people_memory", "cu memorie (brut)"),
                       ("people", "AFIȘAT (netezit)")):
        if any(e["data"].get(key) is None for e in ev):
            continue
        x = np.array([e["data"][key] for e in ev], float)
        v = np.array([x[np.abs(t - T) <= HALF_S].mean() for T, _ in truth])
        mae = float(np.mean(np.abs(v - real)))
        rows[key] = {"label": label, "mean": float(v.mean()), "bias": float((v - real).mean()), "mae": mae,
                     "accuracy": 1 - mae / float(real.mean()), "per_moment": [round(float(a), 1) for a in v]}
    print(f"Luca: media {real.mean():.1f} oameni la {len(real)} momente ({real.min():.0f}–{real.max():.0f})")
    print(f"{'':24s} {'medie':>6s} {'din Luca':>9s} {'abatere':>8s} {'eroare':>7s} {'acuratețe':>10s}")
    for row in rows.values():
        print(f"{row['label']:24s} {row['mean']:6.1f} {row['mean'] / real.mean():9.0%} {row['bias']:+8.1f} "
              f"{row['mae']:7.1f} {row['accuracy']:10.0%}")
    print("afișat, pe momente:", rows["people"]["per_moment"])
    print("Luca,   pe momente:", [int(n) for n in real])
    speed = {"proc_ms": timer.mean_ms, "proc_fps": 1000 / timer.mean_ms, "frames": r["frames"],
             "clip_s": r["seconds"], "wall_s": r["wall_s"], "fps_with_4k_decode": r["frames"] / r["wall_s"]}
    print(f"procesare: {speed['proc_ms']:.0f} ms/cadru = {speed['proc_fps']:.1f} cadre/s (detector + tracker + module); "
          f"cu decodarea 4K: {r['frames']} cadre în {r['wall_s']:.0f} s = {speed['fps_with_4k_decode']:.1f} cadre/s "
          f"({r['seconds']:.0f} s de clip)")
    if out:
        Path(out).write_text(json.dumps({"camera": CAM, "zone": ZONE, "config": setup, "rows": rows, "speed": speed,
                                         "moments": [[a, b] for a, b in truth]}, ensure_ascii=False, indent=1) + "\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--moments", type=int, help="doar primele N momente (probă rapidă)")
    ap.add_argument("--json", help="scrie rezultatele într-un fișier JSON")
    ap.add_argument("--step", type=int, default=3, help="se procesează un cadru din atâtea (3 ≈ 8 cadre/s)")
    ap.add_argument("--verify", action="store_true", help="doar verificarea configului actual, prin motor")
    a = ap.parse_args()
    if a.verify:
        return verify(out=a.json)

    cfg = load_cameras()[CAM]
    zones = ZoneSet.from_dict(load_zones(cfg.get("zones") or CAM), CAM)
    truth = luca_moments(ROOT / "data" / "ground_truth.json")[: a.moments]
    cap = cv2.VideoCapture(resolve_source(cfg["source"]))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    size = tuple(cfg.get("resize_to") or (1920, 1080))

    hd = [   # pe cadrul micșorat la 1080p, ca în motor
        Tracked("A  actual: s, imgsz 960, conf 0,25", "yolo26s.pt", 960, 0.25, zones),
        Tracked("C  s, imgsz 1280, conf 0,10", "yolo26s.pt", 1280, 0.10, zones),
        Tracked("C  s, imgsz 1280, conf 0,15", "yolo26s.pt", 1280, 0.15, zones),
        Tracked("   s, imgsz 1280, conf 0,25", "yolo26s.pt", 1280, 0.25, zones),
        Tracked("E  m, imgsz 1280, conf 0,25", "yolo26m.pt", 1280, 0.25, zones),
        Raw("   brut (fără tracker): s, imgsz 1280", TiledPersonDetector("yolo26s.pt", 1280, 0.10, (1, 1)),
            zones, (0.10, 0.15, 0.25)),
    ]
    uhd = [  # pe cadrul 4K din .MOV
        Raw("D  4K pe bucăți 2×2 + întreg: s, imgsz 960", TiledPersonDetector("yolo26s.pt", 960, 0.25, (2, 2)), zones),
        Raw("D  4K pe bucăți 3×2 + întreg: s, imgsz 960", TiledPersonDetector("yolo26s.pt", 960, 0.25, (3, 2)), zones),
    ]
    values: dict[str, list[float]] = {}
    parents: dict[str, object] = {}
    t_start = time.time()
    for gen, (T, _n) in enumerate(truth):
        first = round((T - LEAD_S) * fps)
        cap.set(cv2.CAP_PROP_POS_FRAMES, first)
        acc: dict[str, list[float]] = {}
        i = 0
        while True:
            ok, frame = cap.read()
            t = (first + i) / fps
            i += 1
            if not ok or t > T + TAIL_S:
                break
            if (i - 1) % a.step:
                continue
            small = cv2.resize(frame, size, interpolation=cv2.INTER_AREA)
            for v, img in [(v, small) for v in hd] + [(v, frame) for v in uhd]:
                if isinstance(v, Raw) and t < T - RAW_LEAD_S:
                    continue
                for sub, n in v.step(img, t, gen).items():
                    parents[v.name + sub] = v
                    if abs(t - T) <= HALF_S:
                        acc.setdefault(v.name + sub, []).append(n)
        for k, lst in acc.items():
            values.setdefault(k, []).append(float(np.mean(lst)))
        print(f"  momentul {T:.0f} s gata ({gen + 1}/{len(truth)}, {time.time() - t_start:.0f} s)", flush=True)

    real = np.array([n for _, n in truth], float)
    rows = []
    for k, v in values.items():
        v = np.array(v)
        mae = float(np.mean(np.abs(v - real)))
        ms = parents[k].timer.mean_ms
        rows.append({"variant": k, "mean": float(v.mean()), "bias": float((v - real).mean()), "mae": mae,
                     "accuracy": 1 - mae / float(real.mean()), "ms": ms, "fps": 1000 / ms,
                     "per_moment": [round(float(x), 1) for x in v]})
    rows.sort(key=lambda r: -r["accuracy"])
    print(f"\nLuca: media {real.mean():.1f} oameni la {len(real)} momente ({real.min():.0f}–{real.max():.0f})")
    print(f"{'variantă':62s} {'medie':>6s} {'din Luca':>9s} {'abatere':>8s} {'eroare':>7s} {'acuratețe':>10s} {'ms/cadru':>9s} {'cadre/s':>8s}")
    for r in rows:
        print(f"{r['variant']:62s} {r['mean']:6.1f} {r['mean'] / real.mean():9.0%} {r['bias']:+8.1f} {r['mae']:7.1f} "
              f"{r['accuracy']:10.0%} {r['ms']:9.0f} {r['fps']:8.1f}")
    ok = [r for r in rows if r["fps"] >= 5]
    if ok:
        print(f"\ncea mai mare acuratețe cu cel puțin 5 cadre/s: {ok[0]['variant']} ({ok[0]['accuracy']:.0%}, {ok[0]['fps']:.1f} cadre/s)")
    if a.json:
        Path(a.json).write_text(json.dumps({
            "camera": CAM, "zone": ZONE, "moments": [[t, n] for t, n in truth], "step": a.step,
            "note": "cadre/s = doar detectorul, măsurat cu ce mai rula pe GPU în acel moment",
            "rows": rows}, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()

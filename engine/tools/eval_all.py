"""Toate scenariile care au „adevăr” (clipurile Blender din data/sintetic), evaluate cu același
Processor ca serverul, pentru pagina „Cazuri de utilizare”.

    engine/.venv/bin/python -m engine.tools.eval_all                  # toate
    engine/.venv/bin/python -m engine.tools.eval_all booth_busy       # doar unele
    engine/.venv/bin/python -m engine.tools.eval_all --no-video       # doar cifrele

Pentru fiecare scenariu scrie:
  - data/evals/<scenariu>.json: ce spune adevărul, ce a găsit engine-ul, diferența (formatul e în
    design/flo_v3/DATE_ENGINE.md, secțiunea „Cazuri”);
  - web/public/cazuri/<scenariu>.mp4: clipul adnotat de engine (zone, chenare, ID-uri) cu o bandă
    jos „ADEVAR / ENGINE” (H.264, 1280 px, cel mult 20 MB; nu intră în git);
și la sfârșit data/evals/index.json, cu toate scenariile evaluate până acum.

**Timp:** clipurile Blender sunt animate la 24 de cadre/s (480 de cadre = 20 s de scenă), dar
MP4-urile sunt scrise la 30 de cadre/s (16 s): timpul din video = timpul din adevăr × 0,8. De aceea
totul se compară pe NUMĂRUL CADRULUI (cadrul 1 = 0 s; cadrul = 1 + secunda din adevăr × 24). Engine-ul
procesează un cadru din două (12 pe secundă de scenă), ca în evaluările pe module.
"""
import argparse
import csv
import json
import subprocess
import time
from pathlib import Path

import cv2
import numpy as np

from ..config import ROOT, load_cameras, load_zones, resolve_source
from . import run_clip

EVALS = ROOT / "data" / "evals"
VIDEOS = ROOT / "web" / "public" / "cazuri"
SCENE_FPS = 24.0
SCENE_S = 20.0       # cât ține un clip Blender întreg, în secunde de scenă (480 de cadre)
MAX_MB = 20.0


def frame_of(t_s: float) -> int:
    """Secunda din adevăr (24 de cadre/s) → numărul cadrului (de la 1)."""
    return int(round(float(t_s) * SCENE_FPS)) + 1


def sec_of(frame: int) -> float:
    return round((frame - 1) / SCENE_FPS, 2)


def match(truth: list[int], found: list[int], before: int, after: int):
    """Potrivire lacomă pe cadre: fiecare moment din adevăr cu cel mai apropiat găsit de engine, de
    la `before` cadre înainte până la `after` cadre după. → (perechi, ratate, în plus)."""
    used, pairs, missed = set(), [], []
    for t in sorted(truth):
        cands = [(abs(f - t), i) for i, f in enumerate(found) if i not in used and -before <= f - t <= after]
        if cands:
            _, i = min(cands)
            used.add(i)
            pairs.append((t, found[i]))
        else:
            missed.append(t)
    return pairs, missed, [f for i, f in enumerate(found) if i not in used]


def iou(a, b) -> float:
    iw, ih = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    if iw <= 0 or ih <= 0:
        return 0.0
    inter = iw * ih
    return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter)


def probe(path: str) -> dict:
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                          "stream=width,height,r_frame_rate,nb_read_packets,duration", "-of", "json", path],
                         capture_output=True, text=True).stdout
    s = json.loads(out)["streams"][0]
    num, den = s["r_frame_rate"].split("/")
    fps, frames = float(num) / float(den), int(s["nb_read_packets"])
    dur = float(s["duration"]) if s.get("duration") else frames / fps   # .webm nu are durata pe flux
    return {"width": s["width"], "height": s["height"], "fps_file": round(fps, 3),
            "frames": frames, "duration_file_s": round(dur, 3)}


class Video:
    """Clipul adnotat: cadrele engine-ului + banda de jos, trimise la ffmpeg (H.264)."""

    def __init__(self, path: Path, fps: float, width: int = 1280, crf: int = 27):
        self.path, self.fps, self.width, self.crf = path, fps, width, crf
        self.proc = None
        self.n = 0

    def write(self, img: np.ndarray):
        if self.proc is None:
            h, w = img.shape[:2]
            out_w = min(self.width, w) // 2 * 2
            self.size = (out_w, int(round(h * out_w / w / 2) * 2))
            gop = max(1, int(round(self.fps)))
            cmd = ["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}",
                   "-r", f"{self.fps}", "-i", "-", "-an", "-vf", f"scale={self.size[0]}:{self.size[1]}",
                   "-c:v", "libx264", "-preset", "medium", "-crf", str(self.crf), "-pix_fmt", "yuv420p",
                   "-g", str(gop), "-movflags", "+faststart", str(self.path)]
            self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        self.proc.stdin.write(img.tobytes())
        self.n += 1

    def close(self) -> dict | None:
        if self.proc is None:
            return None
        self.proc.stdin.close()
        if self.proc.wait() != 0:
            return None
        return {"mb": round(self.path.stat().st_size / 1e6, 2), "fps": self.fps, "frames": self.n,
                "width": self.size[0], "height": self.size[1], "duration_s": round(self.n / self.fps, 2)}


def draw_hud(img: np.ndarray, lines: list[str], banners: list[tuple[str, tuple]]):
    """Banda de jos (ADEVAR / ENGINE) și, sus la mijloc, evenimentele engine-ului din ultima secundă.
    Fără diacritice: fontul OpenCV nu le are."""
    h, w = img.shape[:2]
    s = w / 1280
    lh = int(30 * s)
    if lines:
        top = h - lh * len(lines) - int(10 * s)
        band = img[top:h].copy()
        img[top:h] = (band * 0.25).astype(np.uint8)
        for i, text in enumerate(lines):
            col = (255, 255, 255) if i % 2 == 0 else (253, 231, 153)   # engine = Arctic Blue
            cv2.putText(img, text, (int(12 * s), top + lh * (i + 1) - int(4 * s)), cv2.FONT_HERSHEY_SIMPLEX,
                        0.62 * s, col, max(1, int(1.6 * s)), cv2.LINE_AA)
    y = int(50 * s)
    uniq = list(dict.fromkeys(banners))   # același eveniment de două ori la rând = o singură etichetă
    for text, col in uniq[-3:]:
        (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.8 * s, max(1, int(2 * s)))
        x = (w - tw) // 2
        cv2.rectangle(img, (x - int(12 * s), y - th - int(10 * s)), (x + tw + int(12 * s), y + int(10 * s)), col, -1)
        cv2.putText(img, text, (x, y), cv2.FONT_HERSHEY_SIMPLEX, 0.8 * s, (20, 20, 20), max(1, int(2 * s)), cv2.LINE_AA)
        y += th + int(28 * s)


def draw_credit(img: np.ndarray, text: str):
    """Sursa filmării, mic, în colțul din dreapta-sus (clipurile care nu sunt ale noastre cer creditul lângă ele)."""
    s = img.shape[1] / 1280
    text = text.translate(str.maketrans("țăâîșȚĂÂÎȘ", "taaisTAAIS"))
    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.45 * s, max(1, int(s)))
    x, y = img.shape[1] - tw - int(10 * s), int(8 * s) + th
    box = img[y - th - int(6 * s):y + int(7 * s), x - int(8 * s):]
    box[:] = (box * 0.3).astype(np.uint8)
    cv2.putText(img, text, (x, y), cv2.FONT_HERSHEY_SIMPLEX, 0.45 * s, (235, 235, 235), max(1, int(s)), cv2.LINE_AA)


MINT, YELLOW, CORAL = (162, 213, 57), (106, 212, 245), (116, 97, 255)   # BGR, culorile de stare ale lui Flo


class Case:
    """Un scenariu: adevărul lui, ce urmărește în engine cadru cu cadru și cum le compară."""
    id = ""
    case = 0
    camera_id = ""
    title = ""
    summary = ""
    folder = ""          # data/sintetic/<folder>
    cfg_over: dict | None = None

    def __init__(self):
        self.dir = ROOT / "data" / "sintetic" / (self.folder or self.id)
        self.banners: list[tuple[int, str, tuple]] = []   # (până la cadrul, text, culoare)
        self.frames: list[int] = []
        self.load_truth()

    # --- adevărul
    def events(self) -> list[dict]:
        return list(csv.DictReader(open(self.dir / "events.csv")))

    def gt_frames(self) -> list[dict]:
        if not hasattr(self, "_gt"):
            self._gt = json.load(open(self.dir / "ground_truth_per_frame.json"))["frames"]
        return self._gt

    def gt_people(self, frame: int) -> list[tuple[str, tuple]]:
        """Oamenii din adevăr la un cadru: (id, chenar)."""
        fr = self.gt_frames()[min(max(frame, 1), len(self.gt_frames())) - 1]
        out = []
        for p in fr["people"]:
            if isinstance(p, dict):
                out.append((p["id"], tuple(p["bbox_px"])))
            else:
                out.append((p[0], tuple(p[2:6])))
        return out

    def who(self, frame: int, box, min_iou: float = 0.2) -> str | None:
        """Cine e, în adevăr, omul cu chenarul `box` la cadrul `frame` (cea mai bună suprapunere)."""
        best = max(self.gt_people(frame), key=lambda p: iou(box, p[1]), default=None)
        return best[0] if best and iou(box, best[1]) >= min_iou else None

    def load_truth(self):
        pass

    # --- rularea
    def banner(self, frame: int, text: str, color=MINT, frames: int = 30):
        self.banners.append((frame + frames, text, color))

    def on_frame(self, frame: int, t: float, ft, proc):
        pass

    def hud(self, frame: int) -> list[str]:
        return []

    def before_run(self):
        pass

    def after_run(self):
        pass

    def evaluate(self, r: dict) -> dict:
        raise NotImplementedError

    def module(self, proc, name: str):
        return next((m for m in proc.modules if m.name == name), None)


def spy_departures():
    """Momentul fiecărei plecări numărate de `toilets` (ca în eval_toilets): [(cameră, t, numărată?)]."""
    from ..modules import toilets as T
    log = []
    orig = T.ToiletsModule._depart

    def spy(self, q, pid, t, *a):
        before = q.served_total
        r = orig(self, q, pid, t, *a)
        log.append((self.camera_id, float(t), q.served_total > before))
        return r
    T.ToiletsModule._depart = spy
    return log, lambda: setattr(T.ToiletsModule, "_depart", orig)


class Toilets(Case):
    """Cozile la toalete: sosiri (linia de intrare), plecări (linia de servire), oameni la coadă."""
    count_col = "people_in_queue_lane"
    abandon_target = 0

    def load_truth(self):
        ev = self.events()
        self.t_served = [frame_of(e["time_s"]) for e in ev if "crosses the service line" in e["event"]]
        self.t_arrive = [frame_of(e["time_s"]) for e in ev if "enters" in e["event"] and "queue" in e["event"]
                         or "joins the back of the queue" in e["event"]]
        self.t_quit = [frame_of(e["time_s"]) for e in ev if e["id"] == "QUIT" and "leaves the guide" in e["event"]]
        rows = list(csv.DictReader(open(self.dir / "queue_count_per_frame.csv")))
        self.count = {int(r["frame"]): int(r[self.count_col]) for r in rows}
        self.e_arrive: list[int] = []
        self.e_abandon: list[int] = []
        self.ab_who: list = []
        self.series: list[list] = []
        self.shown: dict[int, int] = {}
        self.yolo: dict[int, int] = {}
        self._last = {"in": 0, "served": 0, "ab": 0}

    def before_run(self):
        self.dep_log, self._unspy = spy_departures()

    def after_run(self):
        self._unspy()

    def on_frame(self, frame, t, ft, proc):
        m = self.module(proc, "toilets")
        q = m.queues["Q1"]
        n_in = proc.line_counts.get("Q1_entry", 0)
        if n_in > self._last["in"]:
            for _per, c in ft.crossings:
                if c.line_id == "Q1_entry" and c.direction > 0:
                    self.e_arrive.append(frame_of(c.t))
            self.banner(frame, "SOSIRE LA COADA", MINT)
        if q.served_total > self._last["served"]:
            self.banner(frame, "PLECARE (a intrat la toaleta)", MINT)
        ab = getattr(q, "abandoned_total", 0)
        if ab > self._last["ab"]:
            la = q.last_abandon or {}
            per = next((x for x in list(ft.people) + list(ft.tentative) + list(ft.ended) if x.id == la.get("track_id")), None)
            self.e_abandon.append(frame_of(la.get("t", t)))
            self.ab_who.append(self.who(frame, per.box) if per is not None else None)
            self.banner(frame, "RENUNTARE: a plecat de la coada", YELLOW, 48)
        self._last = {"in": n_in, "served": q.served_total, "ab": ab}
        self.shown[frame] = int(round(q.people_ema)) if q.people_ema is not None else 0
        self.yolo[frame] = sum(1 for per in ft.people if "Q1" in per.zones)

    def hud(self, frame):
        upto = lambda xs: sum(1 for f in xs if f <= frame)   # noqa: E731
        truth = f"ADEVAR  la coada {self.count.get(frame, 0):2d} | sosiri {upto(self.t_arrive)} | plecari {upto(self.t_served)}"
        eng = (f"ENGINE  la coada {self.shown.get(frame, 0):2d} | sosiri {self._last['in']} | "
               f"plecari {self._last['served']}")
        if self.t_quit or self._last["ab"]:
            truth += f" | renuntari {upto(self.t_quit)}"
            eng += f" | renuntari {self._last['ab']}"
        return [truth, eng]

    def evaluate(self, r):
        deps = [frame_of(t) for cam, t, ok in self.dep_log if ok]
        dups = [frame_of(t) for cam, t, ok in self.dep_log if not ok]
        p_ok, p_miss, p_extra = match(self.t_served, deps, 24, 72)
        a_ok, a_miss, a_extra = match(self.t_arrive, self.e_arrive, 48, 72)
        frames = sorted(self.shown)
        warm = [f for f in frames if f >= frame_of(1.5)]     # prima secundă: încă nu e nimeni confirmat
        truth_n = np.array([self.count[f] for f in warm])
        shown = np.array([self.shown[f] for f in warm])
        yolo = np.array([self.yolo[f] for f in warm])
        last = [e for e in r["events"] if e["module"] == "toilets"][-1]["data"]
        feature_on = "abandoned_total" in last and last.get("abandoned_total") is not None
        ab_pairs, _ab_miss, ab_extra = match(self.t_quit, self.e_abandon, 96, 96)
        ab_ok = len(ab_pairs) == len(self.t_quit) and not ab_extra
        truth = {
            "service_line_crossings": {"count": len(self.t_served), "frames": self.t_served,
                                       "time_s": [sec_of(f) for f in self.t_served]},
            "arrivals": {"count": len(self.t_arrive), "frames": self.t_arrive, "time_s": [sec_of(f) for f in self.t_arrive]},
            "abandonments": {"count": len(self.t_quit), "frames": self.t_quit, "time_s": [sec_of(f) for f in self.t_quit]},
            "people_in_queue": {"first": self.count[1], "last": self.count[max(self.count)],
                                "max": max(self.count.values()), "min": min(self.count.values()),
                                "median": float(np.median(truth_n))},
        }
        engine = {
            "departures": {"count": len(deps), "frames": deps, "time_s": [sec_of(f) for f in deps],
                           "duplicates_merged": len(dups)},
            "arrivals": {"count": len(self.e_arrive), "frames": self.e_arrive, "time_s": [sec_of(f) for f in self.e_arrive]},
            "abandonments": {"count": len(self.e_abandon), "frames": self.e_abandon,
                             "time_s": [sec_of(f) for f in self.e_abandon], "who": self.ab_who,
                             "active": feature_on},
            # început / sfârșit = mediana cifrei afișate în secundele 2–5 și în ultimele 2 s (la pornire
            # încă nu e nimeni confirmat, deci primul cadru nu spune nimic)
            "people_in_queue": {"first": int(np.median([self.shown[f] for f in warm if f <= frame_of(5)])),
                                "last": int(np.median([self.shown[f] for f in warm if f >= max(warm) - 48])),
                                "max": int(shown.max()),
                                "median": float(np.median(shown)), "yolo_median": float(np.median(yolo)),
                                "yolo_max": int(yolo.max())},
            "last_event": last,
        }
        diff = {
            "departures": {"matched": len(p_ok), "missed_frames": p_miss, "extra_frames": p_extra,
                           "delay_frames": [f - t for t, f in p_ok]},
            "arrivals": {"matched": len(a_ok), "missed_frames": a_miss, "extra_frames": a_extra},
            "abandonments": {"truth": len(self.t_quit), "engine": len(self.e_abandon)},
            "people_in_queue": {"mean_abs_error_shown": round(float(np.mean(np.abs(shown - truth_n))), 2),
                                "mean_abs_error_yolo": round(float(np.mean(np.abs(yolo - truth_n))), 2)},
        }
        outputs = [{"label": "oameni la coadă (maxim)", "value": int(shown.max())},
                   {"label": "plecări numărate", "value": len(deps)},
                   {"label": "timp estimat", "value": last.get("est_wait_min"), "unit": "min"}]
        accuracy = [{"label": "plecări", "engine": len(p_ok), "truth": len(self.t_served)},
                    {"label": "plecări numărate în plus", "value": len(p_extra)},
                    {"label": "sosiri", "engine": len(a_ok), "truth": len(self.t_arrive)},
                    {"label": "oameni la coadă (maxim)", "engine": int(shown.max()), "truth": max(self.count.values())}]
        features = [{"id": "abandon", "label": "Renunțare la coadă", "active": feature_on,
                     "passed": ab_ok if feature_on else False,
                     "target": f"{len(self.t_quit)} din {len(self.t_quit)}" if self.t_quit else "nicio renunțare falsă",
                     "result": (f"{len(ab_pairs)} din {len(self.t_quit)}, {len(ab_extra)} false" if self.t_quit
                                else f"{len(ab_extra)} renunțări false") if feature_on else "oprită"}]
        if feature_on:
            if self.t_quit:
                accuracy.append({"label": "renunțări", "engine": len(ab_pairs), "truth": len(self.t_quit)})
                outputs.insert(2, {"label": "renunță", "value": len(self.e_abandon)})   # cel mult 4 cifre în `outputs`
                engine["abandon_rate_pct"] = round(100 * last["abandon_rate"]) if last.get("abandon_rate") is not None else None
            accuracy.append({"label": "renunțări false", "value": len(ab_extra)})
        series = [[sec_of(f), self.count[f], self.shown[f], self.yolo[f]] for f in frames[::6]]
        return {"truth": truth, "engine": engine, "diff": diff, "outputs": outputs, "accuracy": accuracy,
                "features": features,
                "series": {"label": "oameni la coadă", "columns": ["time_s", "truth", "engine", "yolo"], "points": series}}


class QueueFew(Toilets):
    id, case, camera_id = "toilets_queue_few", 1, "cam_queue_few"
    title = "Toalete, coadă scurtă"
    summary = ("Câțiva oameni se așază la coadă și intră pe rând la toalete. VISUALIZE numără câți așteaptă, "
               "câți pleacă peste linia de servire și estimează timpul de așteptare.")


class QueueMany(Toilets):
    id, case, camera_id = "toilets_queue_many", 2, "cam_queue_many"
    title = "Toalete, coadă lungă"
    count_col = "waiting_in_queue"
    summary = ("O coadă deasă, în care oamenii se acoperă unii pe alții; unul renunță și pleacă. VISUALIZE "
               "completează ce nu vede camera din lungimea cozii și numără plecările.")
    note = ("În coada deasă YOLO vede cam jumătate din oameni; cifra afișată vine din lungimea cozii. "
            "A treia plecare e ratată: omul dispare în cabină fără să treacă linia.")


class Booth(Case):
    id, case, camera_id = "booth_busy", 3, "cam_booth"
    title = "Standul unui sponsor"
    summary = ("Oameni trec prin fața standului, unii se opresc, câțiva intră. VISUALIZE scoate pâlnia "
               "trecători → opriri → intrări și timpul mediu petrecut la stand.")
    note = ("Când se opresc în grup în fața standului, oamenii se acoperă și YOLO vede 2–5 din 7: "
            "de aceea opririle ies mai puține decât în realitate.")

    def load_truth(self):
        ev = self.events()
        self.stops = {e["id"]: frame_of(e["measured_event_time_s"]) for e in ev if e["event"].startswith("stop")}
        self.enters = {e["id"]: frame_of(e["measured_event_time_s"]) for e in ev if e["event"].startswith("enter")}
        self.strip = json.load(open(self.dir / "strip_counts.json"))
        # trecătorii din adevăr, cu cadrul în care intră prima dată în fâșia măsurată
        first = {}
        for fr in self.gt_frames():
            for p in fr["people"]:
                if p.get("in_measured_strip") and p["id"] not in first:
                    first[p["id"]] = fr["frame"]
        self.t_pass = sorted(first.values())
        self._last = {"passersby": 0, "stopped": 0, "entered": 0}
        self.dirs: dict[int, list] = {}

    def on_frame(self, frame, t, ft, proc):
        m = self.module(proc, "booth")
        tot = m.totals
        for key, text in (("stopped", "OPRIRE LA STAND"), ("entered", "INTRARE IN STAND")):
            if tot[key] > self._last[key]:
                self.banner(frame, text, MINT)
        self._last = {k: tot[k] for k in self._last}
        self._front = tot["stopped"] - tot["direct_entries"]
        for per in ft.people:   # sensul fiecărui trecător: prima și ultima poziție în culoar
            if "corridor" in per.zones:
                d = self.dirs.setdefault(per.id, [per.foot[0], per.foot[0]])
                d[1] = per.foot[0]

    def hud(self, frame):
        upto = lambda xs: sum(1 for f in xs if f <= frame)   # noqa: E731
        # oprirea / intrarea din adevăr se numără după pragul engine-ului (4 s oprit, 2 s înăuntru)
        return [f"ADEVAR  trecatori {upto(self.t_pass):2d} | opriri {upto([f + 96 for f in self.stops.values()])} | "
                f"intrari {upto([f + 48 for f in self.enters.values()])}",
                f"ENGINE  trecatori {self._last['passersby']:2d} | opriri {self._front} | intrari {self._last['entered']}"]

    def evaluate(self, r):
        d = [e for e in r["events"] if e["module"] == "booth"][-1]["data"]
        east = sum(1 for a, b in self.dirs.values() if b - a > 40)
        west = sum(1 for a, b in self.dirs.values() if a - b > 40)
        dwell = {}
        for fr in self.gt_frames():
            for p in fr["people"]:
                if p["id"] in {**self.stops, **self.enters} and (p.get("in_stop_zone") or p.get("in_customer_area")):
                    dwell[p["id"]] = dwell.get(p["id"], 0) + 1 / SCENE_FPS
        truth = {"passersby": self.strip["distinct_people_in_measured_strip_0_20s"],
                 "passersby_left_to_right": self.strip["moving_east_left_to_right"],
                 "passersby_right_to_left": self.strip["moving_west_right_to_left"],
                 "stops_in_front": len(self.stops), "entries": len(self.enters),
                 "funnel_stopped": len(self.stops) + len(self.enters),
                 "avg_dwell_s": round(float(np.mean(list(dwell.values()))), 1),
                 "stop_ids": sorted(self.stops), "entry_ids": sorted(self.enters)}
        engine = {"passersby": d["passersby"], "passersby_left_to_right": east, "passersby_right_to_left": west,
                  "stops_in_front": d["stopped_front_only"], "entries": d["entered"], "funnel_stopped": d["stopped"],
                  "avg_dwell_s": d["avg_dwell_s"], "stop_rate": d["stop_rate"], "enter_rate": d["enter_rate"]}
        diff = {k: engine[k] - truth[k] for k in ("passersby", "passersby_left_to_right", "passersby_right_to_left",
                                                  "stops_in_front", "entries", "funnel_stopped")}
        diff["avg_dwell_s"] = round(engine["avg_dwell_s"] - truth["avg_dwell_s"], 1) if engine["avg_dwell_s"] else None
        outputs = [{"label": "trec", "value": d["passersby"]}, {"label": "se opresc", "value": d["stopped"]},
                   {"label": "intră", "value": d["entered"]},
                   {"label": "timp mediu la stand", "value": d["avg_dwell_s"], "unit": "s"}]
        accuracy = [{"label": "trecători", "engine": d["passersby"], "truth": truth["passersby"]},
                    {"label": "opriri în fața standului", "engine": d["stopped_front_only"], "truth": len(self.stops)},
                    {"label": "intrări", "engine": d["entered"], "truth": len(self.enters)},
                    {"label": "timp mediu (s)", "engine": d["avg_dwell_s"], "truth": truth["avg_dwell_s"]}]
        return {"truth": truth, "engine": engine, "diff": diff, "outputs": outputs, "accuracy": accuracy, "features": []}


class Restricted(Case):
    id, case, camera_id = "restricted_backstage", 4, "cam_restricted"
    title = "Zonă interzisă, backstage"
    summary = ("Câțiva oameni trec de bandă și intră în zona interzisă; alții doar merg pe lângă ea sau se "
               "opresc chiar la margine. VISUALIZE dă alertă doar pentru cei care au intrat cu adevărat.")

    def load_truth(self):
        gt = json.load(open(self.dir / "intrusions.json"))
        self.gt = gt
        self.t_in = {e["id"]: frame_of(e["time_s"]) for e in gt["entries"]}
        self.t_out = {e["id"]: frame_of(e["time_s"]) for e in gt["exits"]}
        rows = list(csv.DictReader(open(self.dir / "forbidden_count_per_frame.csv")))
        col = next(c for c in rows[0] if c not in ("frame", "time_s"))
        self.count = {int(r["frame"]): int(r[col]) for r in rows}
        self.alerts: list[dict] = []
        self.in_zone: dict[int, int] = {}
        self._entries = 0
        self.seen_ids: dict[int, dict] = {}

    def on_frame(self, frame, t, ft, proc):
        m = self.module(proc, "safety")
        if m.last_status == ft.t or not self.in_zone:   # cifra trimisă de modul (la 0,5 s), nu fiecare cadru
            self._now = sum(1 for per in ft.people if "R1" in per.zones)
        self.in_zone[frame] = self._now
        by_id = {per.id: per for per in ft.people}
        for (zid, pid), st in m.inside.items():
            if st["alerted"] and pid not in self.seen_ids and pid in by_id:
                who = self.who(frame, by_id[pid].box)
                self.seen_ids[pid] = {"frame": frame, "track_id": pid, "who": who,
                                      "entered_frame": frame_of(st["first"])}
                self.banner(frame, "ALERTA: INTRARE IN ZONA INTERZISA", CORAL, 48)
        self._entries = m.entries_total

    def hud(self, frame):
        upto = sum(1 for f in self.t_in.values() if f <= frame)
        return [f"ADEVAR  intrari {upto} | in zona acum {self.count.get(frame, 0)}",
                f"ENGINE  alerte  {self._entries} | in zona acum {self.in_zone.get(frame, 0)}"]

    def evaluate(self, r):
        alerts = [e for e in r["events"] if e["module"] == "safety" and e["type"] == "alert"]
        entries = [e for e in alerts if e["data"]["event"] == "entry"]
        exits = [e for e in alerts if e["data"]["event"] == "exit"]
        found = sorted(self.seen_ids.values(), key=lambda a: a["frame"])
        left = dict(self.t_in)
        caught, false = [], []
        for a in found:
            if a["who"] in left:
                caught.append({"id": a["who"], "truth_frame": left.pop(a["who"]), "alert_frame": a["frame"],
                               "delay_s": round((a["frame"] - self.t_in[a["who"]]) / SCENE_FPS, 2)})
            else:
                false.append(a)
        never = self.gt["never_inside"]
        truth = {"entries": len(self.t_in), "intruders": sorted(self.t_in),
                 "entry_frames": self.t_in, "exit_frames": self.t_out,
                 "max_in_zone": max(self.count.values()),
                 "never_inside": {k: v["closest_foot_to_polygon_m"] for k, v in never.items() if k in ("K2", "K3")}}
        engine = {"alerts": len(entries), "alert_frames": [e["frame"] for e in entries],
                  "alerted_people": [a["who"] for a in found], "exits": len(exits),
                  "max_in_zone": max(self.in_zone.values()),
                  "threshold_s": entries[0]["data"]["threshold_s"] if entries else None,
                  "snapshots": sum(1 for e in entries if e["data"].get("snapshot"))}
        diff = {"caught": caught, "missed": sorted(left), "false_alerts": len(false),
                "false_alert_people": [a["who"] for a in false],
                "max_in_zone": engine["max_in_zone"] - truth["max_in_zone"]}
        outputs = [{"label": "alerte de intrare", "value": len(entries)},
                   {"label": "oameni în zonă (maxim)", "value": engine["max_in_zone"]},
                   {"label": "alerta vine după", "value": max((c["delay_s"] for c in caught), default=None), "unit": "s"}]
        accuracy = [{"label": "intrări prinse", "engine": len(caught), "truth": len(self.t_in)},
                    {"label": "alarme false", "value": len(false)},
                    {"label": "oameni în zonă (maxim)", "engine": engine["max_in_zone"], "truth": truth["max_in_zone"]},
                    {"label": "ieșiri", "engine": len(exits), "truth": len(self.t_out)}]
        for a in entries:   # capturile nu intră în JSON
            a["data"].pop("snapshot", None)
        return {"truth": truth, "engine": engine, "diff": diff, "outputs": outputs, "accuracy": accuracy,
                "features": [], "passed": len(caught) == len(self.t_in) and not false}


class Fall(Case):
    """Căderile: alertele `kind: fall` ale modulului safety, potrivite cu omul din adevăr după chenar."""
    folder_truth_low = False

    def load_truth(self):
        self.t_down: dict[str, int] = {}     # om → cadrul în care ajunge la sol
        self.t_up: dict[str, int] = {}       # om → cadrul în care începe să se ridice
        self.low: list[dict] = []            # posturi joase care NU sunt căderi (fall_no)
        for e in self.events():
            if "measured_on_ground_s" in e:
                self.t_down[e["id"]] = frame_of(e["measured_on_ground_s"])
                self.t_up[e["id"]] = frame_of(e["measured_starts_getting_up_s"])
            elif e.get("posture"):
                self.low.append({"id": e["id"], "posture": e["posture"]})
        self.lying = {fr["frame"]: sum(1 for p in fr["people"] if p.get("lying")) for fr in self.gt_frames()}
        self.t_assist = self.truth_assist()
        self.alerts: dict[int, dict] = {}    # id-ul din engine → ce s-a întâmplat cu el
        self.short: dict[int, dict] = {}     # la orizontală, dar fără alertă (sub prag sau fără coborâre)
        self._n = 0
        self._down_now = 0
        self.feature_on = False

    def truth_assist(self, dist_m: float = 1.0, seconds: float = 2.0) -> dict:
        """Din adevăr: lângă ce om căzut stă altcineva (picioarele la < 1 m de corpul întins, pe sol,
        cel puțin 2 s la rând). Pozițiile din imagine se duc în metri cu omografia zonei camerei."""
        from ..config import load_zones
        cam = load_cameras()[self.camera_id]
        zones = load_zones(cam.get("zones") or self.camera_id) or {}
        z = next((z for z in zones.get("zones", []) if z.get("world_xy_m")), None)
        if z is None:
            return {}
        H, _ = cv2.findHomography(np.float32(z["polygon"]), np.float32(z["world_xy_m"]))

        def world(pt):
            return cv2.perspectiveTransform(np.float32([pt]).reshape(-1, 1, 2), H).reshape(2)

        near: dict[tuple, list[int]] = {}
        for fr in self.gt_frames():
            people = {p["id"]: p for p in fr["people"]}
            for k, p in people.items():
                if not p.get("lying"):
                    continue
                a, b = world(p["head_px"]), world(p["feet_px"])
                ab = b - a
                for o, q in people.items():
                    if o == k or q.get("lying"):
                        continue
                    w = world(q["feet_px"])
                    u = float(np.clip(np.dot(w - a, ab) / (float(np.dot(ab, ab)) or 1.0), 0.0, 1.0))
                    if float(np.linalg.norm(w - (a + u * ab))) < dist_m:
                        near.setdefault((k, o), []).append(fr["frame"])
        out = {}
        for (k, o), fs in near.items():
            run, best = [fs[0]], []
            for f in fs[1:]:
                if f - run[-1] > 12:   # o pauză de peste jumătate de secundă rupe șirul
                    best = max(best, run, key=len)
                    run = []
                run.append(f)
            best = max(best, run, key=len)
            if (best[-1] - best[0]) / SCENE_FPS >= seconds:
                out[k] = {"by": o, "from_s": sec_of(best[0]), "to_s": sec_of(best[-1]),
                          "assisted_from_s": round(sec_of(best[0]) + seconds, 2)}
        return out

    def on_frame(self, frame, t, ft, proc):
        m = self.module(proc, "safety")
        self.feature_on = bool(m.params.get("fall_detect"))
        for cid, c in m.down.items():
            rec = self.alerts.get(cid) if c["alerted"] else self.short.setdefault(cid, {"first": frame_of(c["first"])})
            if c["alerted"] and rec is None:
                self.short.pop(cid, None)
                rec = self.alerts[cid] = {"alert_frame": frame, "who": self.who(frame, c["box"]),
                                          "down_frame": frame_of(c["first"]), "assisted_frame": None,
                                          "torso_deg": int(round(c.get("ang", 0)))}
                self.banner(frame, "ALERTA: OM CAZUT", CORAL, 48)
            rec["last_frame"] = frame_of(c["last"])
            if c["alerted"] and c["assisted"] and rec["assisted_frame"] is None:
                rec["assisted_frame"] = frame
                self.banner(frame, "CINEVA IL AJUTA: gravitate mai mica", YELLOW, 48)
        self._n = m.falls_total
        self._down_now = sum(1 for c in m.down.values() if c["alerted"])

    def hud(self, frame):
        upto = sum(1 for f in self.t_down.values() if f <= frame)
        return [f"ADEVAR  caderi {upto} | la sol acum {self.lying.get(frame, 0)}",
                f"ENGINE  alerte {self._n} | la sol acum {self._down_now}"]

    def evaluate(self, r):
        ev = [e for e in r["events"] if e["module"] == "safety" and e["type"] == "alert" and e["data"].get("kind") == "fall"]
        entries = [e for e in ev if e["data"]["event"] == "entry"]
        for e in ev:
            e["data"].pop("snapshot", None)
        thr = entries[0]["data"]["threshold_s"] if entries else None
        caught, false = [], []
        left = dict(self.t_down)
        for a in sorted(self.alerts.values(), key=lambda a: a["alert_frame"]):
            who = a["who"]
            if who in left and left[who] - 24 <= a["alert_frame"] <= self.t_up[who] + 48:
                down = left.pop(who)
                caught.append({"id": who, "truth_down_frame": down, "alert_frame": a["alert_frame"],
                               "alert_delay_s": round((a["alert_frame"] - down) / SCENE_FPS, 2),
                               "engine_on_ground_s": round((a["last_frame"] - a["down_frame"]) / SCENE_FPS, 1),
                               "truth_on_ground_s": round((self.t_up[who] - down) / SCENE_FPS, 1),
                               "assisted": a["assisted_frame"] is not None,
                               "assisted_from_s": sec_of(a["assisted_frame"]) if a["assisted_frame"] else None})
            else:
                false.append(a)
        truth = {"falls": len(self.t_down), "fallen": sorted(self.t_down),
                 "on_ground_frames": self.t_down, "getting_up_frames": self.t_up,
                 "on_ground_s": {k: round((self.t_up[k] - v) / SCENE_FPS, 1) for k, v in self.t_down.items()},
                 "assisted": self.t_assist,
                 "low_postures_not_falls": self.low,
                 "people_in_low_postures": len({p["id"] for p in self.low})}
        engine = {"active": self.feature_on, "alerts": len(self.alerts), "threshold_s": thr,
                  "alerted_people": [a["who"] for a in self.alerts.values()],
                  "alert_frames": [a["alert_frame"] for a in self.alerts.values()],
                  "horizontal_without_alert": len(self.short),
                  "events": len(ev)}
        diff = {"caught": caught, "missed": sorted(left), "false_alerts": len(false),
                "false_alert_people": [a["who"] for a in false]}
        ok = self.feature_on and not left and not false
        features = [{"id": "fall", "label": "Alertă de cădere", "active": self.feature_on,
                     "passed": ok if self.feature_on else False,
                     "target": f"{len(self.t_down)} din {len(self.t_down)}" if self.t_down else "zero alerte",
                     "result": (f"{len(caught)} din {len(self.t_down)}, {len(false)} alarme false" if self.t_down
                                else f"{len(self.alerts)} alerte") if self.feature_on else "oprită"}]
        if self.t_down:
            outputs = [{"label": "alerte de cădere", "value": len(self.alerts)},
                       {"label": "alerta vine după", "value": max((c["alert_delay_s"] for c in caught), default=None), "unit": "s"},
                       {"label": "căderi cu cineva lângă om", "value": sum(1 for c in caught if c["assisted"])}]
            as_ok = sum(1 for c in caught if c["assisted"] and c["id"] in self.t_assist)
            as_false = sum(1 for c in caught if c["assisted"] and c["id"] not in self.t_assist)
            diff["assisted"] = {"truth": sorted(self.t_assist), "engine": sorted(c["id"] for c in caught if c["assisted"])}
            accuracy = [{"label": "căderi prinse", "engine": len(caught), "truth": len(self.t_down)},
                        {"label": "alarme false", "value": len(false)},
                        {"label": "căderi cu cineva lângă om", "engine": as_ok, "truth": len(self.t_assist)},
                        {"label": "„asistat” pus greșit", "value": as_false},
                        {"label": "timp la sol (s, în medie)",
                         "engine": round(float(np.mean([c["engine_on_ground_s"] for c in caught])), 1) if caught else None,
                         "truth": round(float(np.mean(list(truth["on_ground_s"].values()))), 1)}]
        else:
            outputs = [{"label": "alerte de cădere", "value": len(self.alerts)},
                       {"label": "oameni în posturi joase", "value": truth["people_in_low_postures"]}]
            accuracy = [{"label": "alarme false", "value": len(self.alerts)},
                        {"label": "oameni în posturi joase, fără alertă",
                         "engine": truth["people_in_low_postures"] - len({a["who"] for a in self.alerts.values()}),
                         "truth": truth["people_in_low_postures"]}]
        return {"truth": truth, "engine": engine, "diff": diff, "outputs": outputs, "accuracy": accuracy,
                "features": features, "passed": ok}


class FallYes(Fall):
    id, case, camera_id = "fall_yes_plaza", 5, "cam_fall"
    title = "Căderi în piață"
    summary = ("Trei oameni cad pe rând și rămân la pământ; lângă unul dintre ei se oprește cineva. VISUALIZE "
               "dă alertă pentru fiecare om căzut și scade gravitatea când cineva îl ajută.")
    note = ("Alerta înseamnă „verificare de către om”, nu diagnostic. Într-o mulțime deasă un om căzut nu se "
            "vede: acolo urmărim densitatea și valul.")


class FallNo(Fall):
    id, case, camera_id = "fall_no_plaza", 6, "cam_fall_no"
    title = "Oameni care stau jos, fără căderi"
    summary = ("Aceeași piață, fără nicio cădere: oamenii stau turcește, în genunchi, ghemuiți sau pe jos, "
               "sprijiniți în mâini. VISUALIZE nu trebuie să dea nicio alertă.")


class Surge(Case):
    id, case, camera_id = "crowd_surge", 7, "cam_surge"
    title = "Val în mulțime, în fața scenei"
    summary = ("Public foarte strâns în fața scenei, peste 6 oameni pe metru pătrat. Din stânga-spate pornește un val "
               "care îi împinge pe oameni spre față-dreapta. VISUALIZE măsoară densitatea pe jumătatea din față și pe cea "
               "din spate și dă alertă când mulțimea începe să se miște brusc, toată în aceeași direcție.")
    note = ("În mulțimea atât de deasă se văd doar capete și umeri: YOLO numără o parte din oameni, deci densitatea e "
            "„cel puțin”. Valul se vede din mișcarea imaginii (flux optic), nu din numărătoare.")
    ZONES = {"front_half": ("față", "people_front_half_30m2", "density_front_half_30m2_per_m2"),
             "back_half": ("spate", "people_back_half_30m2", "density_back_half_30m2_per_m2")}
    WAVE = (6.0, 11.0)     # s în adevăr: valul traversează zona (CITESTE.txt)
    # ce se întâmplă în clip după val (CITESTE.txt): oamenii se împotrivesc și se depărtează de colțul strivit,
    # apoi se dau înapoi și cei din spate pleacă
    PHASES = [(0.0, 6.0, "calm"), (6.0, 11.0, "val"), (11.0, 15.0, "recul"), (15.0, 20.01, "retragere")]
    QUIET = 5.0            # până aici nu are voie nicio alertă
    CALM = 5.5             # partea calmă pe care se calibrează pragul

    def load_truth(self):
        rows = list(csv.DictReader(open(self.dir / "count_per_frame.csv")))
        self.count = {zid: {int(r["frame"]): int(r[c]) for r in rows} for zid, (_n, c, _d) in self.ZONES.items()}
        self.dens = {zid: {int(r["frame"]): float(r[d]) for r in rows} for zid, (_n, _c, d) in self.ZONES.items()}
        self.all = {int(r["frame"]): int(r["people_in_measured_area_60m2"]) for r in rows}
        self.t_motion = self.truth_motion()
        self.rows: list[dict] = []
        self.alerts: list[dict] = []
        self.feature_on = False
        self.thr = None
        self._active: set[str] = set()

    def truth_motion(self) -> dict:
        """Mișcarea reală a oamenilor din fiecare jumătate, pe cadru: media vitezelor picioarelor (m/s pe sol,
        x = spre dreapta, y = spre scenă), din ground_truth_per_frame.json. Fișierul are 25 MB și nu intră în
        git, deci rezultatul (mic) se păstrează în truth_motion.json, lângă el."""
        small = self.dir / "truth_motion.json"
        big = self.dir / "ground_truth_per_frame.json"
        if not big.exists():
            return {k: {int(f): v for f, v in d.items()} for k, d in json.loads(small.read_text())["zones"].items()}
        z = json.load(open(self.dir / "zones.json"))
        ma = z["measured_area"]
        H, _ = cv2.findHomography(np.float32(ma["image_px"]), np.float32(ma["world_xy_m"]))
        ymid = z["front_half"]["world_xy_m"][0][1]
        frames = json.load(open(big))["frames"]
        pos = []
        for fr in frames:
            ids = [p[0] for p in fr["people"]]
            if ids:
                w = cv2.perspectiveTransform(np.float32([[p[5], p[6]] for p in fr["people"]]).reshape(-1, 1, 2), H).reshape(-1, 2)
            else:
                w = np.zeros((0, 2))
            pos.append({i: (float(a), float(b), bool(p[7])) for i, (a, b), p in zip(ids, w, fr["people"])})
        out = {zid: {} for zid in self.ZONES}
        lag = 2   # ca engine-ul: un cadru din două
        for k in range(lag, len(frames)):
            now, before = pos[k], pos[k - lag]
            acc = {zid: [] for zid in self.ZONES}
            for pid, (x, y, inside) in now.items():
                if inside and pid in before:
                    acc["front_half" if y >= ymid else "back_half"].append(
                        ((x - before[pid][0]) * SCENE_FPS / lag, (y - before[pid][1]) * SCENE_FPS / lag))
            for zid, v in acc.items():
                a = np.array(v) if v else np.zeros((1, 2))
                out[zid][frames[k]["frame"]] = [round(float(a[:, 0].mean()), 4), round(float(a[:, 1].mean()), 4), len(v)]
        small.write_text(json.dumps({"note": "media vitezelor picioarelor oamenilor din zonă, pe cadru: [spre dreapta m/s, "
                                             "spre scenă m/s, câți oameni]; calculat de engine/tools/eval_all.py din "
                                             "ground_truth_per_frame.json", "zones": out}) + "\n")
        return out

    def truth_vec(self, zid: str, f0: int, f1: int):
        """Media mișcării reale între două cadre: (viteză m/s, direcție în grade: 0 = dreapta, 90 = spre scenă)."""
        v = [self.t_motion[zid][f][:2] for f in range(max(3, f0), f1 + 1) if f in self.t_motion[zid]]
        if not v:
            return None, None
        mx, my = float(np.mean([a for a, _ in v])), float(np.mean([b for _, b in v]))
        return round(float(np.hypot(mx, my)), 3), int(round(np.degrees(np.arctan2(my, mx)) % 360))

    def on_frame(self, frame, t, ft, proc):
        m = self.module(proc, "crowd")
        self.feature_on = bool(m.params.get("surge_detect"))
        self.thr = float(m.params["surge_speed"])
        self.dir_name = m._dir_name
        row = {"frame": frame}
        for zid in self.ZONES:
            st = m.state[zid]
            d, mo = st["data"] or {}, st["motion"]
            row[zid] = {"now": st["now"], "people": d.get("people"), "density": d.get("density"), "level": d.get("level"),
                        "speed": None if mo is None else round(mo["speed"], 3),
                        "coherence": None if mo is None else round(mo["coherence"], 2),
                        "deg": None if mo is None else int(round(mo["deg"])), "surge": st["surge"] is not None}
            if st["surge"] is not None and zid not in self._active:
                self.alerts.append({"frame": frame, "time_s": sec_of(frame), "zone_id": zid,
                                    "direction_deg": int(round(st["surge"]["deg"])), "direction": m._dir_name(st["surge"]["deg"]),
                                    "speed": round(mo["speed"], 3), "since_s": round(st["surge"]["since"], 2)})
                text = f"ALERTA: VAL IN MULTIME ({self.ZONES[zid][0]}), spre {self.alerts[-1]['direction']}"
                self.banner(frame, text.translate(str.maketrans("țăâîș", "taais")), CORAL, 60)
            (self._active.add if st["surge"] is not None else self._active.discard)(zid)
        self.rows.append(row)

    def hud(self, frame):
        r = self.rows[-1]
        f, b = r["front_half"], r["back_half"]

        def dens(v):
            return "-" if v is None else f"{v:.1f}"
        sp = max((x["speed"] or 0.0) for x in (f, b))
        return [f"ADEVAR  fata {self.count['front_half'].get(frame, 0)} oameni, {self.dens['front_half'].get(frame, 0):.1f}/m2 | "
                f"spate {self.count['back_half'].get(frame, 0)} oameni, {self.dens['back_half'].get(frame, 0):.1f}/m2",
                f"ENGINE  fata cel putin {f['now']}, {dens(f['density'])}/m2 | spate cel putin {b['now']}, {dens(b['density'])}/m2"
                f" | miscare comuna {sp:.2f} m/s" + (f" (prag {self.thr:.2f})" if self.feature_on else "")]

    def evaluate(self, r):
        rows = self.rows
        last = rows[-1]["frame"]
        zones, over_total, seen_e, seen_t = {}, 0, 0.0, 0.0
        for zid, (name, _c, _d) in self.ZONES.items():
            use = [x for x in rows if x[zid]["people"] is not None]
            e_people = float(np.mean([x[zid]["people"] for x in use]))
            t_people = float(np.mean([self.count[zid][x["frame"]] for x in use]))
            e_dens = float(np.mean([x[zid]["density"] for x in use]))
            t_dens = float(np.mean([self.dens[zid][x["frame"]] for x in use]))
            over = sum(1 for x in use if x[zid]["people"] > self.count[zid][x["frame"]])
            calm = [x[zid]["speed"] for x in rows if sec_of(x["frame"]) <= self.CALM and x[zid]["speed"] is not None]
            wave = [x[zid]["speed"] for x in rows if self.WAVE[0] <= sec_of(x["frame"]) <= self.WAVE[1] and x[zid]["speed"] is not None]
            zones[zid] = {
                "name": name, "people_truth_mean": round(t_people, 1), "people_engine_mean": round(e_people, 1),
                "seen_pct": round(100 * e_people / t_people) if t_people else None,
                "density_truth_mean": round(t_dens, 2), "density_engine_mean": round(e_dens, 2),
                "density_truth_max": max(self.dens[zid][x["frame"]] for x in use),
                "density_engine_max": max(x[zid]["density"] for x in use),
                "samples_over_truth": over, "samples": len(use),
                "calm_max_speed": round(max(calm), 3) if calm else None,
                "wave_max_speed": round(max(wave), 3) if wave else None,
            }
            over_total += over
            seen_e += e_people
            seen_t += t_people
        calm_max = max((z["calm_max_speed"] or 0.0) for z in zones.values())
        quiet = [a for a in self.alerts if a["time_s"] <= self.QUIET]
        in_wave = [a for a in self.alerts if self.WAVE[0] <= a["time_s"] <= self.WAVE[1]]
        other = [a for a in self.alerts if a not in quiet and a not in in_wave]
        for a in self.alerts:   # direcția reală a oamenilor din zonă, în secunda de dinaintea alertei
            a["phase"] = next((name for t0, t1, name in self.PHASES if t0 <= a["time_s"] < t1), None)
            sp, deg = self.truth_vec(a["zone_id"], a["frame"] - 24, a["frame"])
            a["truth_speed"], a["truth_direction_deg"] = sp, deg
            a["truth_direction"] = None if deg is None else self.dir_name(deg)
            a["direction_error_deg"] = None if deg is None else int(abs((a["direction_deg"] - deg + 180) % 360 - 180))
        wave_dir = {zid: self.truth_vec(zid, frame_of(self.WAVE[0]), min(last, frame_of(self.WAVE[1]))) for zid in self.ZONES}
        truth = {"measured_area_m2": 60.0, "halves_m2": 30.0,
                 "people_in_area_first": self.all[1], "people_in_area_max": max(self.all.values()),
                 "density_first": {zid: self.dens[zid][1] for zid in self.ZONES},
                 "density_max": {zid: max(self.dens[zid].values()) for zid in self.ZONES},
                 "wave_s": list(self.WAVE), "quiet_until_s": self.QUIET,
                 "wave_motion": {zid: {"speed": v[0], "direction_deg": v[1],
                                       "direction": None if v[1] is None else self.dir_name(v[1])} for zid, v in wave_dir.items()},
                 "clip_covered_s": sec_of(last)}
        engine = {"active": self.feature_on, "threshold_speed": self.thr, "calm_max_speed": round(calm_max, 3),
                  "threshold_over_calm": round(self.thr / calm_max, 2) if calm_max else None,
                  "alerts": self.alerts, "zones": zones,
                  "events": sum(1 for e in r["events"] if e["type"] == "alert")}
        diff = {"alerts_in_quiet_part": len(quiet), "alerts_in_wave": len(in_wave), "alerts_after_wave": len(other),
                "first_alert_s": self.alerts[0]["time_s"] if self.alerts else None,
                "first_alert_after_wave_start_s": round(self.alerts[0]["time_s"] - self.WAVE[0], 2) if self.alerts else None,
                "people_seen_pct": round(100 * seen_e / seen_t) if seen_t else None,
                "samples_over_truth": over_total}
        ok = self.feature_on and bool(in_wave) and not quiet
        first = in_wave[0] if in_wave else None
        partial = None
        if sec_of(last) < SCENE_S - 0.5:   # clipul nu e încă randat tot: se spune limpede cât acoperă evaluarea
            partial = {"covered_s": sec_of(last), "of_s": SCENE_S, "frames": last, "of_frames": int(SCENE_S * SCENE_FPS)}
            self.note = (f"Evaluare pe clipul parțial: primele {sec_of(last):.0f} s din {SCENE_S:.0f} (restul e încă la randat). "
                         "Partea calmă și valul sunt întregi în ea. " + type(self).note)
        f, b = zones["front_half"], zones["back_half"]
        outputs = [{"label": "densitate în față", "value": f["density_engine_max"], "unit": "/m²", "at_least": True},
                   {"label": "densitate în spate", "value": b["density_engine_max"], "unit": "/m²", "at_least": True}]
        if self.feature_on:
            outputs += [{"label": "alertă de val la", "value": first["time_s"] if first else None, "unit": "s"},
                        {"label": "direcția valului", "value": first["direction"] if first else None}]
        accuracy = [{"label": "oameni văzuți în față (în medie)", "engine": round(f["people_engine_mean"]), "truth": round(f["people_truth_mean"])},
                    {"label": "oameni văzuți în spate (în medie)", "engine": round(b["people_engine_mean"]), "truth": round(b["people_truth_mean"])},
                    {"label": "momente cu mai mulți oameni numărați decât sunt", "value": over_total}]
        result = "funcția e oprită"
        if self.feature_on:
            accuracy += [{"label": "alerte în partea calmă (0–5 s)", "value": len(quiet)},
                         {"label": "alertă în timpul valului (6–11 s)", "engine": 1 if in_wave else 0, "truth": 1}]
            if first and first["direction_error_deg"] is not None:
                accuracy.append({"label": "direcția valului (grade)", "engine": first["direction_deg"], "truth": first["truth_direction_deg"]})
            if other:   # reculul și retragerea de după val: tot mișcări comune ale mulțimii, nu alarme în gol
                accuracy.append({"label": "alerte după val (recul, retragere)", "value": len(other)})
            result = (f"alertă la {first['time_s']:.1f} s, spre {first['direction']}" if first else "nicio alertă în timpul valului") \
                + f"; {len(quiet)} alerte între 0 și 5 s"
        features = [{"id": "surge", "label": "Alertă „val în mulțime”", "active": self.feature_on, "passed": ok,
                     "target": "alertă între 6 și 11 s, nimic între 0 și 5 s", "result": result},
                    {"id": "density_halves", "label": "Densitate pe jumătăți (față / spate)", "active": True,
                     "passed": over_total == 0, "target": "„cel puțin”: niciodată peste adevăr",
                     "result": f"vede {diff['people_seen_pct']}% din oameni; {over_total} momente peste adevăr"}]
        pts = []
        for x in rows[::6]:
            fr = x["frame"]
            sp = [x[zid]["speed"] for zid in self.ZONES if x[zid]["speed"] is not None]
            pts.append([sec_of(fr), self.dens["front_half"][fr], x["front_half"]["density"], self.dens["back_half"][fr],
                        x["back_half"]["density"], max(sp) if sp else None])
        return {"truth": truth, "engine": engine, "diff": diff, "outputs": outputs, "accuracy": accuracy,
                "features": features, "passed": ok, "partial": partial,
                "series": {"label": "densitate (oameni/m²) și mișcarea comună (m/s)",
                           "columns": ["time_s", "truth_front", "engine_front", "truth_back", "engine_back", "motion_speed"],
                           "points": pts}}


class Real(Case):
    """Cazul 8: aceleași reguli pe filmări cu oameni reali. Nu e un clip Blender, deci are rularea lui:
      - coada de la local (`cam_queue_real`, filmarea brută 610–821 s) față de numărătoarea de mână a lui Luca
        (data/ground_truth.json, 21 de momente), exact ca `exp_queue_count --verify`;
      - intersecția (`cam_crowd`): ce vede engine-ul în zonă; nu există numărătoare de mână pe tot cadrul.
    Video-ul: un minut din coadă, CU blurul engine-ului în el (site public), apoi intersecția. Blurul se
    verifică pe cifre (claritatea din dreptunghiurile capetelor față de sursă); nimeni nu se uită la cadre."""
    id, case, camera_id = "real_footage", 8, "cam_queue_demo"
    title = "Pe imagini reale"
    summary = ("Aceleași reguli, pe filmări cu oameni reali: coada de la ridicarea comenzii la un local (filmată din "
               "spate, cu acordul localului) și o intersecție aglomerată. Unde camera nu vede pe toată lumea, "
               "VISUALIZE spune „cel puțin”.")
    note = ("La coada reală oamenii stau grupați și se acoperă: plecările nu se pot număra corect (24 numărate față de "
            "6 reale), deci apare doar „cel puțin X oameni așteaptă”, fără timp estimat. În intersecție YOLO vede "
            "cam o treime din oameni.")
    custom = True
    QUEUE_CAM, QUEUE_ZONE, CROWD_CAM = "cam_queue_real", "Q1", "cam_crowd"
    LEAD_S = 10.0                      # engine-ul pornește cu 10 s înaintea primului moment numărat
    VIDEO_QUEUE = (720.0, 750.0)       # ce parte din coadă intră în video (14 oameni, apoi 17)
    # video-ul se scrie doar dacă 95% din capete au rămas cu sub 10% din claritatea lor din sursă ȘI niciun cap
    # nu a rămas mai clar de 10% din claritatea mediană a capetelor din sursă
    BLUR_MAX = 0.1
    CROWD_VIDEO_START = 21.0           # cadrul fix al intersecției începe la 20,8 s; cifrele se iau pe 25–30,6 s
    CROP = {"heads_by_hand": 37, "yolo": 13,
            "source": "un decupaj din intersecție, numărat de mână de Claude Code pe 12 dec (CLAUDE.md)"}

    def run_custom(self, video: bool = True) -> dict | None:
        from ..pipeline import head_rects
        from .exp_queue_count import HALF_S, luca_moments
        cams = load_cameras()
        qcfg, ccfg = cams[self.QUEUE_CAM], cams[self.CROWD_CAM]
        for cfg in (qcfg, ccfg):
            if not Path(resolve_source(cfg["source"])).exists():
                print(f"{self.id}: lipsește sursa camerei {cfg['id']}")
                return None
        truth = luca_moments(ROOT / "data" / "ground_truth.json")
        real = np.array([n for _, n in truth], float)

        def hand(t):   # numărătoarea de mână cea mai apropiată de secunda t
            return min(truth, key=lambda m: abs(m[0] - t))[1]

        VIDEOS.mkdir(parents=True, exist_ok=True)
        parts = [VIDEOS / "_real_queue.mp4", VIDEOS / "_real_crowd.mp4"]
        lap = lambda im: float(cv2.Laplacian(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var())   # noqa: E731

        # --- coada reală
        qclip = probe(resolve_source(qcfg["source"]))
        qstep = max(1, round(qclip["fps_file"] / qcfg["proc_fps"]))
        vid = Video(parts[0], qclip["fps_file"] / qstep, crf=20) if video else None
        sharp_heads, sharp_all, src_heads, after_heads, state = [], [], [], [], {"unblurred": 0}
        qcredit, ccredit = cams[self.camera_id].get("credit"), ccfg.get("credit")

        def on_queue(frame, t, ft, out, proc):
            proc.want_plain = True
            if not self.VIDEO_QUEUE[0] <= t < self.VIDEO_QUEUE[1]:
                return
            q = self.module(proc, "toilets").queues[self.QUEUE_ZONE]
            shown = int(round(q.people_ema)) if q.people_ema is not None else 0
            plain = proc.last_plain
            if not proc.blur_on or plain is None:   # fără blur nu se scrie niciun cadru cu oameni reali
                state["unblurred"] += 1
                return
            # blurul, pe cifre: același cadru, sursă față de blurat (fiecare cadru care intră în video)
            raw = cv2.resize(proc.raw_image, (plain.shape[1], plain.shape[0]), interpolation=cv2.INTER_AREA)
            a = lap(raw)
            sharp_all.append(lap(plain) / a if a > 0 else 0.0)
            for x1, y1, x2, y2 in head_rects(proc.last_blur_boxes or [], proc.cfg["blur_head_frac"]):
                x1, y1, x2, y2 = (int(max(0, v)) for v in (x1 + 2, y1 + 2, x2 - 2, y2 - 2))
                if x2 - x1 >= 8 and y2 - y1 >= 8:
                    a, b = lap(raw[y1:y2, x1:x2]), lap(plain[y1:y2, x1:x2])
                    if a > 0:
                        sharp_heads.append(b / a)
                        src_heads.append(a)
                        after_heads.append(b)
            if vid is not None:
                draw_hud(out, [f"ADEVAR (numarat de mana)  {hand(t)} oameni asteapta",
                               f"ENGINE  cel putin {shown} oameni asteapta"], [])
                if qcredit:
                    draw_credit(out, qcredit)
                vid.write(out)

        t0 = time.time()
        with zone_params(PARAM_OVER):
            rq = run_clip.run(self.QUEUE_CAM, start=truth[0][0] - self.LEAD_S, end=truth[-1][0] + 1.0,
                              on_frame=on_queue, cfg_over={"blur_on": True})
        qinfo = vid.close() if vid else None
        ev = [e for e in rq["events"] if e["module"] == "toilets" and e["zone_id"] == self.QUEUE_ZONE]
        tt = np.array([e["t"] for e in ev])
        per = {}
        for key in ("people_yolo", "people"):
            x = np.array([e["data"].get(key) or 0 for e in ev], float)
            per[key] = np.array([x[np.abs(tt - T) <= HALF_S].mean() for T, _ in truth])
        shown = per["people"]
        mae = float(np.mean(np.abs(shown - real)))
        over = int(np.sum(shown > real + 0.5))
        last = ev[-1]["data"]
        p95 = float(np.percentile(sharp_heads, 95)) if sharp_heads else None
        # raportul pe fiecare cap sare acolo unde sursa e deja ștearsă (cap la marginea cadrului, în umbră): de aceea
        # se verifică și cel mai clar cap de după blur față de claritatea obișnuită (mediană) a capetelor din sursă
        worst = float(np.max(after_heads) / np.median(src_heads)) if src_heads else None
        over_lim = [a for r, a in zip(sharp_heads, src_heads) if r > self.BLUR_MAX]
        blur_ok = (p95 is not None and p95 <= self.BLUR_MAX and worst <= self.BLUR_MAX and not state["unblurred"])
        blur = {"how": "varianța Laplacianului în dreptunghiul fiecărui cap, cadrul blurat față de sursă (1 = la fel de clar)",
                "frames_checked": len(sharp_all), "heads_checked": len(sharp_heads),
                "head_sharpness_vs_source_median": round(float(np.median(sharp_heads)), 4) if sharp_heads else None,
                "head_sharpness_vs_source_p95": round(p95, 4) if p95 is not None else None,
                "head_sharpness_vs_source_max": round(float(np.max(sharp_heads)), 4) if sharp_heads else None,
                "sharpest_head_after_blur_vs_source_median": round(worst, 4) if worst is not None else None,
                "heads_over_limit": len(over_lim),
                "heads_over_limit_source_sharpness_vs_median": (round(float(np.max(over_lim) / np.median(src_heads)), 4)
                                                                if over_lim else None),
                "frame_sharpness_vs_source_median": round(float(np.median(sharp_all)), 4) if sharp_all else None,
                "limit": self.BLUR_MAX, "limit_p95": self.BLUR_MAX, "frames_without_blur": state["unblurred"], "ok": blur_ok}
        if not blur_ok:   # nu se păstrează nimic din ce nu e verificat ca blurat
            qinfo = None
            parts[0].unlink(missing_ok=True)
        mem_s = self.module(rq["processor"], "toilets").params.get("people_memory_s")

        # --- intersecția
        cclip = probe(resolve_source(ccfg["source"]))
        cstep = max(1, round(cclip["fps_file"] / ccfg["proc_fps"]))
        vid2 = Video(parts[1], cclip["fps_file"] / cstep, crf=20) if video else None
        zid = next(z["id"] for z in (load_zones(ccfg.get("zones") or self.CROWD_CAM) or {}).get("zones", []) if z["type"] == "crowd")
        crop = self.CROP

        def on_crowd(frame, t, ft, out, proc):
            if vid2 is None:
                return
            d = self.module(proc, "crowd").state[zid]["data"] or {}
            dens = "-" if d.get("density") is None else f"{d['density']:.2f}"
            draw_hud(out, [f"ADEVAR  fara numaratoare pe tot cadrul; pe un decupaj YOLO vede {crop['yolo']} din ~{crop['heads_by_hand']} de capete",
                           f"ENGINE  cel putin {d.get('people', 0)} oameni in zona | cel putin {dens}/m2"], [])
            if ccredit:
                draw_credit(out, f"Video: {ccredit}")
            vid2.write(out)

        with zone_params(PARAM_OVER):
            rc = run_clip.run(self.CROWD_CAM, start=self.CROWD_VIDEO_START, on_frame=on_crowd)
        cinfo = vid2.close() if vid2 else None
        cev = [e["data"] for e in rc["events"] if e["module"] == "crowd" and e["zone_id"] == zid
               and e["t"] >= float(ccfg["start_s"])]
        people = np.array([d["people"] for d in cev], float)
        dens = np.array([d["density"] for d in cev if d["density"] is not None], float)
        levels = sorted({d["level"] for d in cev if d["level"]})

        # --- video-ul: coada (blurată), apoi intersecția
        info = None
        path = VIDEOS / f"{self.id}.mp4"
        if video and qinfo and cinfo:
            crf = 28
            while True:
                cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", str(parts[0]), "-i", str(parts[1]), "-filter_complex",
                       "[0:v]fps=12,scale=1280:720,setsar=1[a];[1:v]fps=12,scale=1280:720,setsar=1[b];[a][b]concat=n=2:v=1[v]",
                       "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p",
                       "-g", "12", "-movflags", "+faststart", str(path)]
                if subprocess.run(cmd).returncode != 0:
                    break
                mb = path.stat().st_size / 1e6
                if mb <= MAX_MB or crf >= 40:
                    n = qinfo["frames"] / qinfo["fps"] + cinfo["frames"] / cinfo["fps"]
                    info = {"mb": round(mb, 2), "fps": 12.0, "frames": int(round(n * 12)), "width": 1280, "height": 720,
                            "duration_s": round(n, 2), "blurred": True,
                            "parts": [{"what": "coada de la local, cu blur", "from_s": 0.0, "to_s": round(qinfo["frames"] / qinfo["fps"], 2)},
                                      {"what": "intersecția", "from_s": round(qinfo["frames"] / qinfo["fps"], 2), "to_s": round(n, 2)}]}
                    break
                crf += 3
        for part in parts:
            part.unlink(missing_ok=True)
        prev_path = EVALS / f"{self.id}.json"
        if not blur_ok:
            path.unlink(missing_ok=True)
        elif info is None and path.exists() and prev_path.exists():   # --no-video: rămâne video-ul de dinainte
            info = json.loads(prev_path.read_text()).get("video_info")

        gt = json.loads((ROOT / "data" / "ground_truth.json").read_text())[self.QUEUE_CAM]
        truth_out = {"queue": {"counted_by": gt["counted_by"], "interval_s": gt["interval_s"], "moments": len(truth),
                               "people_mean": round(float(real.mean()), 1), "people_min": int(real.min()),
                               "people_max": int(real.max()), "per_moment": [int(n) for n in real],
                               "departures_total": gt["departures_total"]},
                     "crowd": {"hand_count": "nu există pe tot cadrul", "crop": crop}}
        engine = {"queue": {"camera_id": self.QUEUE_CAM, "model": qcfg["model"], "imgsz": qcfg["imgsz"],
                            "people_memory_s": mem_s, "rate_source": last.get("rate_source"),
                            "shown_mean": round(float(shown.mean()), 1), "yolo_now_mean": round(float(per["people_yolo"].mean()), 1),
                            "per_moment": [round(float(v), 1) for v in shown],
                            "accuracy": round(1 - mae / float(real.mean()), 2), "mean_error": round(mae, 1),
                            "departures_shown": False, "frames": rq["frames"], "wall_s": round(rq["wall_s"])},
                  "crowd": {"camera_id": self.CROWD_CAM, "zone_id": zid, "interval_s": [ccfg["start_s"], ccfg["end_s"]],
                            "people_mean": round(float(people.mean()), 1), "people_min": int(people.min()),
                            "people_max": int(people.max()), "density_mean": round(float(dens.mean()), 2),
                            "area_m2": cev[-1]["area_m2"], "levels": levels},
                  "blur_check": blur}
        diff = {"queue_shown_minus_hand": round(float((shown - real).mean()), 1),
                "queue_shown_pct_of_hand": round(100 * float(shown.mean()) / float(real.mean())),
                "queue_moments_over_hand": over,
                "crowd_crop_seen_pct": round(100 * crop["yolo"] / crop["heads_by_hand"])}
        outputs = [{"label": "oameni care așteaptă la local", "value": int(round(float(shown.mean()))), "at_least": True},
                   {"label": "oameni văzuți în intersecție", "value": int(round(float(people.mean()))), "at_least": True},
                   {"label": "densitate în intersecție", "value": round(float(dens.mean()), 2), "unit": "/m²", "at_least": True}]
        accuracy = [{"label": f"oameni la coadă (media pe {len(truth)} momente numărate de mână)",
                     "engine": round(float(shown.mean()), 1), "truth": round(float(real.mean()), 1)},
                    {"label": "momente cu mai mulți oameni afișați decât numărați", "value": over},
                    {"label": "capete văzute pe un decupaj din intersecție", "engine": crop["yolo"], "truth": crop["heads_by_hand"]}]
        series = [[round(T - truth[0][0], 1), int(n), round(float(v), 1)] for (T, n), v in zip(truth, shown)]
        out = {
            "id": self.id, "case": self.case, "camera_id": self.camera_id, "title": self.title, "passed": bool(blur_ok),
            "summary": self.summary, "outputs": outputs, "accuracy": accuracy, "features": [], "note": self.note,
            "video": f"/cazuri/{self.id}.mp4" if info else None, "video_info": info,
            "clip": {"queue": {"file": "filmarea brută de la local (nu intră în proiect)", **qclip,
                               "interval_s": [truth[0][0] - self.LEAD_S, truth[-1][0] + 1.0], "processed_frames": rq["frames"],
                               "processed_every": qstep, "video_interval_s": list(self.VIDEO_QUEUE)},
                     "crowd": {"file": str(ccfg["source"]), **cclip, "interval_s": [self.CROWD_VIDEO_START, ccfg["end_s"]],
                               "processed_frames": rc["frames"], "processed_every": cstep, "credit": ccfg.get("credit")}},
            "truth": truth_out, "engine": engine, "diff": diff,
            "series": {"label": "oameni care așteaptă la local", "columns": ["time_s", "truth", "engine"], "points": series},
            "generated_at": int(time.time()),
        }
        EVALS.mkdir(parents=True, exist_ok=True)
        (EVALS / f"{self.id}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
        print(f"{self.id}: coada {rq['frames']} cadre + intersecția {rc['frames']} cadre în {time.time() - t0:.0f} s | "
              f"la coadă afișat {shown.mean():.1f} față de {real.mean():.1f} numărați de mână ({diff['queue_shown_pct_of_hand']}%), "
              f"{over} momente peste; în intersecție cel puțin {people.mean():.0f} oameni, {dens.mean():.2f}/m² | "
              f"blur {'OK' if blur_ok else 'NU TRECE (fără video)'}: claritatea în capete {blur['head_sharpness_vs_source_median']} din sursă "
              f"(95% sub {blur['head_sharpness_vs_source_p95']}; cel mai clar cap după blur: "
              f"{blur['sharpest_head_after_blur_vs_source_median']} din claritatea mediană a sursei; "
              f"{blur['heads_checked']} capete în {blur['frames_checked']} cadre)"
              + (f" | video {info['mb']} MB" if info else ""))
        return out


CASES: list[type[Case]] = [QueueFew, QueueMany, Booth, Restricted, FallYes, FallNo, Surge, Real]
PARAM_OVER: dict = {}   # --param cheie=valoare: params de zonă suprascriși doar pentru rularea asta (funcții în probă)


class zone_params:
    """Suprascrie params din fișierele de zone cât ține blocul `with` (ca --param din eval_toilets)."""

    def __init__(self, over: dict):
        self.over = over

    def __enter__(self):
        from .. import pipeline as P
        self.P, self.orig = P, P.ZoneSet.from_dict
        if self.over:
            orig, over = self.orig, self.over

            def patched(d, cid=""):
                zs = orig(d, cid)
                zs.params = {**zs.params, **over}
                return zs
            P.ZoneSet.from_dict = staticmethod(patched)

    def __exit__(self, *exc):
        self.P.ZoneSet.from_dict = self.orig


def run_case(cls: type[Case], video: bool = True) -> dict | None:
    if getattr(cls, "custom", False):
        return cls().run_custom(video)
    cams = load_cameras()
    if cls.camera_id not in cams:
        print(f"{cls.id}: camera {cls.camera_id} nu e în cameras.json")
        return None
    cfg = {**cams[cls.camera_id], **(cls.cfg_over or {})}
    src = resolve_source(cfg["source"])
    if not Path(src).exists():
        print(f"{cls.id}: lipsește clipul {cfg['source']}")
        return None
    case = cls()
    clip = probe(src)
    fps = float(cfg.get("fps") or clip["fps_file"])
    step = max(1, round(fps / cfg["proc_fps"]))
    VIDEOS.mkdir(parents=True, exist_ok=True)
    path = VIDEOS / f"{case.id}.mp4"
    crf = 27
    while True:
        case = cls()
        vid = Video(path, fps / step, crf=crf) if video else None

        def on_frame(frame, t, ft, out, proc, case=case, vid=vid):
            case.on_frame(frame, t, ft, proc)
            if vid is not None:
                draw_hud(out, case.hud(frame), [(text, col) for until, text, col in case.banners if until >= frame])
                vid.write(out)

        case.before_run()
        t0 = time.time()
        try:
            with zone_params(PARAM_OVER):
                r = run_clip.run(cls.camera_id, on_frame=on_frame, cfg_over=cls.cfg_over)
        finally:
            case.after_run()
        info = vid.close() if vid else None
        if info is None or info["mb"] <= MAX_MB or crf >= 40:
            break
        crf += 3
    res = case.evaluate(r)
    prev_path = EVALS / f"{case.id}.json"
    if info is None and path.exists() and prev_path.exists():   # --no-video: video-ul de la rularea dinainte rămâne
        info = json.loads(prev_path.read_text()).get("video_info")
    out = {
        "id": case.id, "case": case.case, "camera_id": case.camera_id, "title": case.title,
        "passed": res.pop("passed", True), "summary": case.summary,
        "outputs": res.pop("outputs"), "accuracy": res.pop("accuracy"), "features": res.pop("features"),
        "note": getattr(case, "note", None),
        "video": f"/cazuri/{case.id}.mp4" if info else None, "video_info": info,
        "clip": {"file": str(cfg["source"]), **clip, "fps_scene": fps,
                 "duration_scene_s": round(clip["frames"] / fps, 2),
                 "processed_frames": r["frames"], "processed_every": step},
        **res,
        "generated_at": int(time.time()),
    }
    EVALS.mkdir(parents=True, exist_ok=True)
    (EVALS / f"{case.id}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    acc = "; ".join(f"{a['label']} {a['engine']} din {a['truth']}" if "truth" in a else f"{a['label']} {a['value']}"
                    for a in out["accuracy"])
    print(f"{case.id}: {r['frames']} cadre în {time.time() - t0:.0f} s | {acc}"
          + (f" | video {info['mb']} MB" if info else ""))
    return out


def write_index():
    """index.json din fișierele <scenariu>.json care există, în ordinea cazurilor."""
    cases = []
    for path in EVALS.glob("*.json"):
        if path.name == "index.json":
            continue
        d = json.loads(path.read_text())
        cases.append({"id": d["id"], "file": path.name, "case": d["case"], "camera_id": d["camera_id"],
                      "passed": d["passed"], "title": d["title"], "video": d["video"],
                      "features": d.get("features", [])})
    cases.sort(key=lambda c: (c["case"], c["id"]))
    (EVALS / "index.json").write_text(json.dumps({"generated_at": int(time.time()), "cases": cases},
                                                 ensure_ascii=False, indent=1) + "\n")
    return cases


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scenarios", nargs="*", help="implicit: toate")
    ap.add_argument("--no-video", action="store_true")
    ap.add_argument("--param", action="append", default=[], metavar="cheie=valoare",
                    help="suprascrie un param de zonă doar pentru rularea asta (de ex. --param count_abandon=true)")
    ap.add_argument("--out", help="alt folder pentru JSON-uri (probe), în loc de data/evals")
    ap.add_argument("--source", help="alt clip pentru scenariile cerute (de ex. crowd_surge_partial.mp4, cât clipul întreg e la randat)")
    a = ap.parse_args()
    for kv in a.param:
        k, v = kv.split("=", 1)
        try:
            PARAM_OVER[k] = json.loads(v)
        except ValueError:
            PARAM_OVER[k] = v
    if a.out:
        global EVALS
        EVALS = Path(a.out)
    by_id = {c.id: c for c in CASES}
    for sid in a.scenarios or list(by_id):
        if sid not in by_id:
            print(f"{sid}: scenariu necunoscut ({', '.join(by_id)})")
            continue
        if a.source:
            by_id[sid].cfg_over = {**(by_id[sid].cfg_over or {}), "source": a.source}
        run_case(by_id[sid], video=not a.no_video)
    cases = write_index()
    print(f"index: {EVALS / 'index.json'} ({len(cases)} scenarii)")


if __name__ == "__main__":
    main()

"""O cameră = sursă video + Processor (detector → track-uri → module → desen), într-un fir.

`Processor` nu are fir și nici ceas: primește cadre și timpul lor. Îl folosește camera în timp
real (`CameraPipeline`) și testul pe clip (`engine/tools/run_clip.py`), cadru cu cadru.
Scoate ultimul cadru adnotat (JPEG, pentru /video/<camera_id>) și evenimentele modulelor (bus).
"""
import logging
import threading
import time

import cv2
import numpy as np

from .bus import bus
from .config import load_zones, resolve_source
from .detector import PersonTracker, TiledPersonDetector, Track
from .geometry import DIRECTIONS, ZoneSet
from .modules import REGISTRY
from .sources import VideoSource
from .tracks import FrameTracks, TrackManager

log = logging.getLogger("visualize")
ZONE_COLORS = {
    "queue": (0, 200, 255), "restricted": (0, 0, 255), "corridor": (255, 200, 0),
    "front": (0, 255, 255), "inside": (0, 255, 0), "crowd": (255, 0, 255), "area": (200, 200, 200),
    "exclude": (90, 90, 90),
}
STATUS_EVERY_S = 0.25


def _color(track_id):
    if track_id is None:
        return (180, 180, 180)
    rng = np.random.default_rng(track_id * 7919)
    return tuple(int(c) for c in rng.integers(80, 256, 3))


def blur_people(img: np.ndarray, tracks: list[Track]):
    h, w = img.shape[:2]
    for t in tracks:
        x1, y1, x2, y2 = t.box
        pad = 0.08 * (x2 - x1)
        x1, y1 = max(int(x1 - pad), 0), max(int(y1 - pad), 0)
        x2, y2 = min(int(x2 + pad), w), min(int(y2 + pad), h)
        if x2 - x1 < 2 or y2 - y1 < 2:
            continue
        roi = img[y1:y2, x1:x2]
        # pixelare + blur: nu se mai recunoaște nimic, dar se vede că e un om
        small = cv2.resize(roi, (max(2, (x2 - x1) // 12), max(2, (y2 - y1) // 12)),
                           interpolation=cv2.INTER_LINEAR)
        img[y1:y2, x1:x2] = cv2.GaussianBlur(
            cv2.resize(small, (x2 - x1, y2 - y1), interpolation=cv2.INTER_NEAREST), (0, 0), 3)


def blur_frame(img: np.ndarray, sigma_frac: float = 0.015) -> np.ndarray:
    """Tot cadrul cu un Gaussian puternic (sigma = 1,5% din lățime, ~29 px la 1080p): fețele nu se
    recunosc, nici la oamenii pe care YOLO i-a ratat, dar siluetele se văd sub chenare.
    Se calculează pe cadrul micșorat de 4 ori (același rezultat vizual, de ~16 ori mai repede)."""
    h, w = img.shape[:2]
    small = cv2.resize(img, (max(2, w // 4), max(2, h // 4)), interpolation=cv2.INTER_AREA)
    small = cv2.GaussianBlur(small, (0, 0), max(1.0, sigma_frac * w / 4))
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def head_rects(boxes, head_frac: float = 0.30, min_w_frac: float = 0.6):
    """Dreptunghiul capului pentru fiecare chenar: partea de sus `head_frac` din înălțime, dar cel
    puțin `min_w_frac` × lățimea chenarului (la oamenii din care se vede doar bustul, 30% din chenar
    ar acoperi doar fruntea), cu puțină margine în lateral și deasupra."""
    out = []
    for x1, y1, x2, y2 in boxes:
        bw, bh = x2 - x1, y2 - y1
        if bw < 2 or bh < 2:
            continue
        hh = min(bh, max(head_frac * bh, min_w_frac * bw))
        out.append((x1 - 0.08 * bw, y1 - 0.1 * hh, x2 + 0.08 * bw, y1 + hh))
    return out


def blur_heads(img: np.ndarray, boxes, light_sigma: float = 0.0035, head_frac: float = 0.30,
               strong_sigma: float = 0.015, min_w_frac: float = 0.6) -> np.ndarray:
    """Blurul pentru oameni reali în fluxul afișat: un blur UȘOR pe tot cadrul (sigma =
    `light_sigma` × lățimea; fețele ratate de YOLO nu se recunosc, dar scena se vede) + un blur
    PUTERNIC (ca la "full") pe capul fiecărui om detectat, cu margini moi."""
    h, w = img.shape[:2]
    sl = light_sigma * w
    if sl >= 3:    # pe cadrul micșorat de 2 ori: același rezultat, de ~4 ori mai repede
        small = cv2.GaussianBlur(cv2.resize(img, (w // 2, h // 2), interpolation=cv2.INTER_AREA), (0, 0), sl / 2)
        light = cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)
    elif sl > 0:
        light = cv2.GaussianBlur(img, (0, 0), sl)
    else:
        light = img
    rects = head_rects(boxes, head_frac, min_w_frac)
    if not rects:
        return light.copy() if light is img else light
    strong = blur_frame(img, strong_sigma)
    k = 4                                   # masca se face la 1/4 din rezoluție
    feather = max(1.5, 0.004 * w / k)       # marginea moale (~8 px la 1080p)
    mh, mw = h // k + 1, w // k + 1
    mask = np.zeros((mh, mw), np.uint8)
    grow = 2 * feather                      # capul rămâne acoperit complet după înmuierea marginii
    for x1, y1, x2, y2 in rects:
        cv2.rectangle(mask, (int(x1 / k - grow), int(y1 / k - grow)),
                      (int(np.ceil(x2 / k + grow)), int(np.ceil(y2 / k + grow))), 255, -1)
    mask = cv2.GaussianBlur(mask, (0, 0), feather)
    out = light.copy()
    m = int(np.ceil(4 * feather + grow)) * k   # cât se întinde masca în jurul fiecărui cap
    for x1, y1, x2, y2 in rects:
        ax1, ay1 = max(0, int(x1) - m) // k * k, max(0, int(y1) - m) // k * k
        ax2, ay2 = min(w, int(x2) + m), min(h, int(y2) + m)
        if ax2 - ax1 < k or ay2 - ay1 < k:
            continue
        sub = mask[ay1 // k:ay1 // k + (ay2 - ay1 + k - 1) // k, ax1 // k:ax1 // k + (ax2 - ax1 + k - 1) // k]
        a = cv2.resize(sub, (sub.shape[1] * k, sub.shape[0] * k), interpolation=cv2.INTER_LINEAR)
        a = (a[:ay2 - ay1, :ax2 - ax1].astype(np.float32) / 255.0)[..., None]
        roi = (slice(ay1, ay2), slice(ax1, ax2))
        out[roi] = (strong[roi] * a + light[roi] * (1.0 - a) + 0.5).astype(np.uint8)
    return out


def _label(out, text, org, scale, bg, fg=(0, 0, 0)):
    th_ = max(1, int(scale))
    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.5 * scale, th_)
    x, y = int(org[0]), int(org[1])
    x = max(0, min(x, out.shape[1] - tw - 6))   # eticheta rămâne întreagă în cadru (zone cu colțul de sus în dreapta)
    cv2.rectangle(out, (x, y - th - 6), (x + tw + 6, y), bg, -1)
    cv2.putText(out, text, (x + 3, y - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5 * scale, fg, th_, cv2.LINE_AA)


def blur_base(img: np.ndarray, detections: list[Track], blur=False, blur_sigma: float = 0.015,
              blur_boxes=None, blur_light: float = 0.0035, blur_head_frac: float = 0.30) -> np.ndarray:
    """Cadrul fără niciun desen: o copie, cu blurul cerut (False | True/"boxes" | "full" | "heads").
    E și imaginea de la /video/{id}?overlay=0."""
    if blur == "full":
        return blur_frame(img, blur_sigma)
    if blur == "heads":
        boxes = blur_boxes if blur_boxes is not None else [d.box for d in detections]
        return blur_heads(img, boxes, blur_light, blur_head_frac, blur_sigma)
    out = img.copy()
    if blur:
        blur_people(out, detections)  # toate detecțiile, nu doar oamenii confirmați
    return out


def draw(img: np.ndarray, ft: FrameTracks | None, detections: list[Track], zones: ZoneSet | None,
         blur=False, blur_sigma: float = 0.015, line_counts: dict | None = None,
         blur_boxes=None, blur_light: float = 0.0035, blur_head_frac: float = 0.30,
         overlays: dict | None = None, count: int | None = None, base: np.ndarray | None = None) -> np.ndarray:
    """Cadrul afișat: blur (False | True/"boxes" | "full" | "heads"), zonele cu numărul de oameni din
    ele, liniile cu direcția și trecerile, chenarele oamenilor (ID-ul lipit; gri = încă sub 1 s).
    "heads" = blur puternic pe capete (`blur_boxes`: chenarele de acum + cele pierdute de curând)
    + blur ușor pe tot cadrul. `overlays` (de la module, de ex. crowd): zone_id → eticheta și
    culoarea zonei + oamenii numărați în ea (un punct pe cap). `count` = „oameni în cadru” la
    camerele fără tracking. `base` = cadrul deja blurat (din `blur_base`), pe care se desenează direct."""
    out = base if base is not None else blur_base(img, detections, blur, blur_sigma, blur_boxes, blur_light,
                                                  blur_head_frac)
    scale = max(out.shape[1] / 1280, 0.5)
    people = ft.people if ft else []
    if zones and (zones.zones or zones.lines):
        overlay = out.copy()
        ov = overlays or {}
        for z in zones.zones:
            poly = np.array(z.polygon, dtype=np.int32)
            cv2.fillPoly(overlay, [poly], ov.get(z.id, {}).get("color") or ZONE_COLORS.get(z.type, (200, 200, 200)))
        out = cv2.addWeighted(overlay, 0.18, out, 0.82, 0)
        for z in zones.zones:
            poly = np.array(z.polygon, dtype=np.int32)
            col = ov.get(z.id, {}).get("color") or ZONE_COLORS.get(z.type, (200, 200, 200))
            cv2.polylines(out, [poly], True, col, max(1, int(2 * scale)), cv2.LINE_AA)
            top = min(z.polygon, key=lambda q: q[1])
            if z.id in ov:  # zonă cu desenul ei (crowd): un punct pe capul fiecărui om numărat + eticheta modulului
                # fiecare om numărat: punct pe cap + o linie subțire până unde stă (în zonă); la camerele
                # care filmează razant capul e mult deasupra picioarelor, deci punctul singur ar părea în afara zonei
                r = max(3, int(4 * scale))
                pins = out.copy()
                marks = list(zip(ov[z.id].get("boxes", []), ov[z.id].get("points", [])))
                for (x1, y1, x2, y2), g in marks:
                    c = (int((x1 + x2) / 2), int(y1 + 0.08 * (y2 - y1)))
                    cv2.line(pins, c, (int(g[0]), int(g[1])), col, max(1, int(scale)), cv2.LINE_AA)
                    cv2.circle(pins, (int(g[0]), int(g[1])), max(2, int(2.5 * scale)), col, -1, cv2.LINE_AA)
                out = cv2.addWeighted(pins, 0.55, out, 0.45, 0)
                for (x1, y1, x2, y2), _g in marks:
                    c = (int((x1 + x2) / 2), int(y1 + 0.08 * (y2 - y1)))
                    cv2.circle(out, c, r + 1, (0, 0, 0), -1, cv2.LINE_AA)
                    cv2.circle(out, c, r, col, -1, cv2.LINE_AA)
                _label(out, ov[z.id]["label"], (top[0], top[1] + 22 * scale), scale, col)
                continue
            if z.type == "exclude":  # oamenii de aici sunt ignorați de module (fără chenar)
                n = sum(1 for p in (ft.ignored if ft else []) if p.hidden == z.id)
                _label(out, f"{z.id}: {n} ignorati", (top[0], top[1] + 22 * scale), scale, col, (255, 255, 255))
                continue
            n = sum(1 for p in people if z.id in p.zones)
            _label(out, f"{z.id}: {n}", (top[0], top[1] + 22 * scale), scale, col)
        for ln in zones.lines:
            a, b = (int(ln.a[0]), int(ln.a[1])), (int(ln.b[0]), int(ln.b[1]))
            cv2.line(out, a, b, (255, 255, 255), max(2, int(3 * scale)), cv2.LINE_AA)
            dx, dy = DIRECTIONS.get(ln.in_direction, (0, -1))
            m = ((a[0] + b[0]) // 2, (a[1] + b[1]) // 2)
            cv2.arrowedLine(out, m, (int(m[0] + dx * 40 * scale), int(m[1] + dy * 40 * scale)),
                            (255, 255, 255), max(2, int(3 * scale)), cv2.LINE_AA, tipLength=0.35)
            n = (line_counts or {}).get(ln.id, 0)
            _label(out, f"{ln.id}: {n}", (m[0] + 8, m[1] - 8), scale, (255, 255, 255))
    if ft:
        for p in ft.tentative:
            x1, y1, x2, y2 = map(int, p.box)
            cv2.rectangle(out, (x1, y1), (x2, y2), (150, 150, 150), 1, cv2.LINE_AA)
        for p in people:
            x1, y1, x2, y2 = map(int, p.box)
            col = _color(p.id)
            cv2.rectangle(out, (x1, y1), (x2, y2), col, max(1, int(2 * scale)), cv2.LINE_AA)
            cv2.circle(out, (int(p.foot[0]), int(p.foot[1])), max(2, int(3 * scale)), col, -1)
            _label(out, f"#{p.id}", (x1, y1), scale, col)
    n_people = len(people) if count is None else count
    cv2.rectangle(out, (0, 0), (int(330 * scale), int(44 * scale)), (0, 0, 0), -1)
    cv2.putText(out, f"oameni in cadru: {n_people}", (int(10 * scale), int(31 * scale)),
                cv2.FONT_HERSHEY_SIMPLEX, 0.85 * scale, (255, 255, 255), max(1, int(2 * scale)), cv2.LINE_AA)
    return out


class Processor:
    """Detector + track-uri + module + desen, pentru o cameră. Fără fir, fără ceas."""

    def __init__(self, cfg: dict, emit=None):
        self.cfg = cfg
        self.id = cfg["id"]
        self._emit = emit or (lambda type_, module, zone_id, data: bus.publish(type_, module, self.id, zone_id, data))
        # mulțimi: detector pe bucăți, fără tracking (implicit 2×2 dacă singurul modul e `crowd`)
        tiles = cfg.get("tiles")
        mods = set(cfg.get("modules", [])) - {"debug"}
        if tiles is None and mods == {"crowd"}:
            tiles = [2, 2]
        self.tiled = bool(tiles) and tuple(tiles) != (1, 1)
        if self.tiled:
            self.tracker = TiledPersonDetector(cfg["model"], cfg["imgsz"], cfg["conf"], tuple(tiles),
                                               cfg["tile_overlap"], cfg["tile_full_frame"], cfg["tile_min_width"],
                                               cfg.get("tile_roi"))
        else:
            self.tracker = PersonTracker(cfg["model"], cfg["imgsz"], cfg["conf"])
        self._det_i = 0
        self._last_det: list[Track] = []
        self._pending_zones = None
        self._full_reset = False
        self._head_hold: dict[int, tuple] = {}  # id ByteTrack → (chenar, când l-am văzut ultima dată)
        # comutatorul „Blur”: oprit implicit (blur_on din cameras.json); pornit = modul din blur_people
        self.blur_on = bool(cfg.get("blur_on")) and bool(cfg.get("blur_people"))
        self._apply_zones(load_zones(cfg.get("zones") or self.id))
        self.gen = None
        self.last_ft: FrameTracks | None = None
        self.want_plain = False                    # cineva se uită la /video/{id}?overlay=0
        self.last_plain: np.ndarray | None = None  # ultimul cadru fără desen (cu blur, dacă e pornit)
        self.last_blur_boxes: list | None = None   # chenarele ale căror capete s-ar blura (modul LIVE)

    def set_zones(self, data: dict | None):
        """Zone noi (salvate din /tools/zones, din alt fir): se aplică la începutul cadrului următor."""
        self._pending_zones = (data,)

    def restart(self):
        """Repornirea camerei (din prezentare): la cadrul următor modulele se construiesc din nou,
        deci și totalurile (pâlnia, plecările) pornesc de la zero. O buclă obișnuită a clipului
        resetează doar starea pe oameni."""
        self._full_reset = True

    def _apply_zones(self, data: dict | None):
        """Track-urile și modulele o iau de la zero cu zonele noi."""
        self._zones_data = data
        self.zones = ZoneSet.from_dict(data, self.id)
        params = self.zones.params
        self.tracks = TrackManager(self.zones, params)
        names = list(self.cfg.get("modules", []))
        if self.cfg.get("debug", True) and "debug" not in names:
            names.append("debug")
        self.modules = []
        for name in names:
            cls = REGISTRY.get(name)
            if cls is None:
                log.info("camera %s: modulul %s nu e încă implementat, îl sar", self.id, name)
                continue
            m = cls(self.id, self.zones, params, self._emit)
            m.camera_cfg = self.cfg   # pentru modulele care au nevoie de setările camerei (blurul capturilor)
            self.modules.append(m)
        self.line_counts: dict[str, int] = {}

    def _blur_boxes(self, detections: list[Track], t: float) -> list:
        """Chenarele ale căror capete se blurează: toate detecțiile de acum + cele dispărute de mai
        puțin de `blur_hold_s` (YOLO pierde des oameni un cadru-două în mulțime; capul rămâne blurat)."""
        hold = float(self.cfg.get("blur_hold_s", 0.7))
        for d in detections:
            if d.track_id is not None:
                self._head_hold[d.track_id] = (d.box, t)
        self._head_hold = {k: v for k, v in self._head_hold.items() if 0 <= t - v[1] <= hold}
        seen = {d.track_id for d in detections}
        return [d.box for d in detections] + [v[0] for k, v in self._head_hold.items() if k not in seen]

    def reset(self):
        self._head_hold = {}
        self.tracks.reset()
        for m in self.modules:
            m.reset()
        self.line_counts = {}

    def process(self, image: np.ndarray, t: float, wall: float, gen: int = 0, render: bool = True):
        if self._pending_zones is not None:
            (data,), self._pending_zones = self._pending_zones, None
            self._apply_zones(data)
        if self._full_reset:
            self._full_reset = False
            self._apply_zones(self._zones_data)
        if self.cfg.get("resize_to"):
            image = cv2.resize(image, tuple(self.cfg["resize_to"]), interpolation=cv2.INTER_AREA)
        if gen != self.gen:  # buclă nouă / repornire: totul de la zero
            if self.gen is not None:
                self.reset()
            self.gen = gen
            self._det_i = 0
        # detectorul pe bucăți e scump: poate rula o dată la `detect_every` cadre (între ele, ultimele detecții)
        fresh = not self.tiled or self._det_i % max(1, int(self.cfg.get("detect_every", 1))) == 0
        self._det_i += 1
        if fresh:
            self._last_det = self.tracker(image, gen)
        detections = self._last_det
        h, w = image.shape[:2]
        needs_image = any(m.needs_image for m in self.modules)
        ft = self.tracks.update(detections, t, wall, (w, h), image if needs_image else None, gen)
        ft.detections, ft.detections_fresh = detections, fresh
        for _p, c in ft.crossings:
            if c.direction > 0:
                self.line_counts[c.line_id] = self.line_counts.get(c.line_id, 0) + 1
        for m in self.modules:
            try:
                m.on_frame(ft)
            except Exception:  # noqa: BLE001  un modul stricat nu oprește camera
                log.exception("camera %s: modulul %s a dat eroare", self.id, m.name)
        self.last_ft = ft
        out = None
        if render:
            cfg = self.cfg
            mode = cfg["blur_people"] if self.blur_on else False
            # capetele se țin la zi și cu „Blur” oprit: modul LIVE trimite unde ar pune engine-ul blur
            held = self._blur_boxes(detections, t) if cfg["blur_people"] == "heads" else None
            self.last_blur_boxes = held
            boxes = held if mode == "heads" else None
            overlays = {}
            for m in self.modules:
                overlays.update(m.overlay())
            base = None
            if self.want_plain:   # același cadru blurat, o dată fără desen și o dată cu el
                self.last_plain = blur_base(image, detections, mode, cfg["blur_sigma"], boxes,
                                            cfg["blur_light_sigma"], cfg["blur_head_frac"])
                base = self.last_plain.copy()
            out = draw(image, ft, detections, ft.zones, mode, cfg["blur_sigma"], self.line_counts,
                       boxes, cfg["blur_light_sigma"], cfg["blur_head_frac"], overlays,
                       len(detections) if self.tiled else None, base)
            for m in self.modules:   # desenul propriu al modulelor (omul căzut, săgeata valului)
                try:
                    m.annotate(out)
                except Exception:  # noqa: BLE001
                    log.exception("camera %s: desenul modulului %s", self.id, m.name)
        return ft, out


def _ints(box) -> list:
    return [int(round(float(v))) for v in box]


def live_scene(cfg: dict, ft: FrameTracks, tiled: bool, fps: float | None = None) -> dict:
    """Mesajul `scene` (modul LIVE): mărimea cadrului, zonele și liniile în pixelii lui, clipul."""
    w, h = ft.frame_size
    z = ft.zones
    return {
        "w": int(w), "h": int(h),
        "clip": {"url": f"/clips/{cfg['id']}.mp4", "start_s": cfg["start_s"], "end_s": cfg["end_s"],
                 "fps": fps or cfg.get("fps")},
        "zones": [{"id": q.id, "type": q.type, "polygon": [[round(float(x), 1), round(float(y), 1)] for x, y in q.polygon]}
                  for q in (z.zones if z else [])],
        "lines": [{"id": ln.id, "type": ln.type, "points": [[round(float(ln.a[0]), 1), round(float(ln.a[1]), 1)],
                                                            [round(float(ln.b[0]), 1), round(float(ln.b[1]), 1)]],
                   "in_direction": ln.in_direction, "zone": getattr(ln, "zone", None)}
                  for ln in (z.lines if z else [])],
        "tracked": not tiled,
        "blur_people": cfg.get("blur_people") or None,
    }


def live_frame(cfg: dict, ft: FrameTracks, f, seq: int, processor: "Processor") -> dict:
    """Mesajul `frame` (modul LIVE): secunda din clip, chenarele cu ID și capetele de blurat."""
    w, h = ft.frame_size
    if processor.tiled:
        boxes = [[None, *_ints(d.box)] for d in ft.detections]
        tentative = []
    else:
        boxes = [[p.id, *_ints(p.box)] for p in ft.people]
        tentative = [_ints(p.box) for p in ft.tentative]
    held = processor.last_blur_boxes
    blur = [_ints(r) for r in head_rects(held, cfg["blur_head_frac"])] if held else []
    return {"t_clip": round(float(f.pos_s) - float(cfg["start_s"] or 0), 3), "gen": f.gen, "seq": seq,
            "w": int(w), "h": int(h), "boxes": boxes, "tentative": tentative, "blur": blur,
            "blur_on": processor.blur_on}


class CameraPipeline:
    def __init__(self, cfg: dict):
        self.cfg = cfg
        self.id = cfg["id"]
        self.source = VideoSource(self.id, resolve_source(cfg["source"]), fps=cfg["fps"],
                                  start_s=cfg["start_s"], end_s=cfg["end_s"], loop=cfg["loop"])
        self.processor: Processor | None = None
        self.jpeg: bytes | None = None
        self.jpeg_seq = 0
        self.jpeg_plain: bytes | None = None   # fluxul fără chenare și zone (/video/{id}?overlay=0)
        self.jpeg_plain_seq = 0
        self.plain_until = 0.0                 # se codează doar cât timp îl cere cineva
        self.people = 0
        self.proc_fps = 0.0
        self.error: str | None = None
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name=f"cam-{self.id}", daemon=True)

    def start(self):
        if not self.source.start():
            self.error = self.source.error
            return False
        self._thread.start()
        return True

    def stop(self):
        self._stop.set()
        self.source.stop()

    def restart(self):
        if self.processor is not None:
            self.processor.restart()
        self.source.restart()

    def set_zones(self, data: dict | None):
        if self.processor is not None:
            self.processor.set_zones(data)

    def keep_plain(self, seconds: float = 2.0):
        """Chemată de fluxul /video/{id}?overlay=0 cât timp are un privitor: fără ea, cadrul fără
        desen nu se mai pregătește (camera nu plătește pentru ce nu vede nimeni)."""
        self.plain_until = time.monotonic() + seconds

    @property
    def blur_on(self) -> bool:
        if self.processor is not None:
            return self.processor.blur_on
        return bool(self.cfg.get("blur_on")) and bool(self.cfg.get("blur_people"))

    def set_blur(self, on: bool) -> bool:
        """Comutatorul „Blur” (doar camerele cu `blur_people` îl au). Întoarce starea nouă."""
        if self.processor is not None and self.cfg.get("blur_people"):
            self.processor.blur_on = bool(on)
        return self.blur_on

    def info(self) -> dict:
        f = self.source.latest()
        return {
            "id": self.id, "name": self.cfg.get("name", self.id), "modules": self.cfg.get("modules", []),
            "running": self._thread.is_alive(), "error": self.error or self.source.error,
            "people": self.people, "proc_fps": round(self.proc_fps, 1),
            "pos_s": round(f.pos_s, 2) if f else None, "fps": self.source.fps,
            "start_s": self.cfg["start_s"], "end_s": self.cfg["end_s"],
            "blur_people": self.cfg["blur_people"], "blur_on": self.blur_on, "credit": self.cfg.get("credit"),
            "public_name": self.cfg.get("public_name"), "public_kind": self.cfg.get("public_kind"),
            "video": f"/video/{self.id}",
            "zones_id": self.cfg.get("zones") or self.id,
            "zones": [{"id": z.id, "type": z.type} for z in self.processor.zones.zones] if self.processor else [],
            "lines": [{"id": ln.id, "type": ln.type, "in_direction": ln.in_direction}
                      for ln in self.processor.zones.lines] if self.processor else [],
            "modules_active": [m.name for m in self.processor.modules] if self.processor else [],
        }

    def _run(self):
        cfg = self.cfg
        try:
            self.processor = Processor(cfg)
        except Exception as e:  # noqa: BLE001
            self.error = f"procesorul nu pornește: {e}"
            log.exception("camera %s", self.id)
            return
        min_dt = 1.0 / cfg["proc_fps"]
        last_seq, last_t, last_status = -1, 0.0, 0.0
        scene_key, live_seq = None, 0
        while not self._stop.is_set():
            f = self.source.latest()
            now = time.monotonic()
            if f is None or f.seq == last_seq or now - last_t < min_dt:
                time.sleep(0.005)
                continue
            dt = now - last_t
            last_seq, last_t = f.seq, now
            t = f.pos_s if not self.source.is_live else f.wall
            want_plain = now < self.plain_until
            self.processor.want_plain = want_plain
            ft, out = self.processor.process(f.image, t, f.wall, f.gen)
            self.people = len(ft.detections) if self.processor.tiled else len(ft.people)
            self.proc_fps = 0.8 * self.proc_fps + 0.2 * (1.0 / dt) if dt < 5 else 0.0
            sw = cfg["stream_width"]
            if sw and out.shape[1] > sw:
                out = cv2.resize(out, (sw, int(out.shape[0] * sw / out.shape[1])), interpolation=cv2.INTER_AREA)
            ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, cfg["jpeg_quality"]])
            if ok:
                self.jpeg, self.jpeg_seq = buf.tobytes(), self.jpeg_seq + 1
            plain = self.processor.last_plain if want_plain else None
            if plain is not None:
                if sw and plain.shape[1] > sw:
                    plain = cv2.resize(plain, (sw, int(plain.shape[0] * sw / plain.shape[1])), interpolation=cv2.INTER_AREA)
                ok, buf = cv2.imencode(".jpg", plain, [cv2.IMWRITE_JPEG_QUALITY, cfg["jpeg_quality"]])
                if ok:
                    self.jpeg_plain, self.jpeg_plain_seq = buf.tobytes(), self.jpeg_plain_seq + 1
            if bus.wants_frames or scene_key is None:   # modul LIVE: chenarele pe cadru, doar cât ascultă cineva
                try:
                    key = (id(self.processor.zones), ft.frame_size)
                    if key != scene_key:
                        scene_key = key
                        bus.publish_live("scene", self.id, live_scene(cfg, ft, self.processor.tiled, self.source.fps))
                    if bus.wants_frames:
                        live_seq += 1
                        bus.publish_live("frame", self.id, live_frame(cfg, ft, f, live_seq, self.processor))
                except Exception:  # noqa: BLE001  mesajele LIVE nu au voie să oprească camera
                    log.exception("camera %s: mesajul LIVE", self.id)
            if now - last_status >= STATUS_EVERY_S:
                last_status = now
                bus.publish("status", "camera", self.id, None, {
                    "people": self.people, "proc_fps": round(self.proc_fps, 1),
                    "pos_s": round(f.pos_s, 2), "gen": f.gen,
                    "blur_on": self.blur_on, "blur_available": bool(cfg.get("blur_people")),
                })

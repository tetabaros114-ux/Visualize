"""O cameră = sursă video + detector + desen, într-un fir. Scoate:
- ultimul cadru adnotat (JPEG) pentru /video/<camera_id>
- evenimente `status` cu numărul de oameni din cadru, prin bus."""
import threading
import time

import cv2
import numpy as np

from .bus import bus
from .config import load_zones, resolve_source
from .detector import PersonTracker, Track
from .sources import VideoSource

ZONE_COLORS = {
    "queue": (0, 200, 255), "restricted": (0, 0, 255), "corridor": (255, 200, 0),
    "front": (0, 255, 255), "inside": (0, 255, 0), "crowd": (255, 0, 255), "area": (200, 200, 200),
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


def draw(img: np.ndarray, tracks: list[Track], zones: dict | None, blur, people: int,
         blur_sigma: float = 0.015) -> np.ndarray:
    """blur: False | True/"boxes" (doar chenarele) | "full" (tot cadrul)."""
    if blur == "full":
        out = blur_frame(img, blur_sigma)
    else:
        out = img.copy()
        if blur:
            blur_people(out, tracks)
    if zones:
        overlay = out.copy()
        for z in zones.get("zones", []):
            poly = np.array(z["polygon"], dtype=np.int32)
            col = ZONE_COLORS.get(z["type"], (200, 200, 200))
            cv2.fillPoly(overlay, [poly], col)
            cv2.polylines(out, [poly], True, col, 2, cv2.LINE_AA)
        out = cv2.addWeighted(overlay, 0.18, out, 0.82, 0)
        for ln in zones.get("lines", []):
            a, b = (tuple(map(int, p)) for p in ln["points"])
            cv2.line(out, a, b, (255, 255, 255), 3, cv2.LINE_AA)
    scale = max(out.shape[1] / 1280, 0.5)
    for t in tracks:
        x1, y1, x2, y2 = map(int, t.box)
        col = _color(t.track_id)
        cv2.rectangle(out, (x1, y1), (x2, y2), col, max(1, int(2 * scale)), cv2.LINE_AA)
        if t.track_id is not None:
            label = f"#{t.track_id}"
            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5 * scale, max(1, int(scale)))
            cv2.rectangle(out, (x1, y1 - th - 6), (x1 + tw + 6, y1), col, -1)
            cv2.putText(out, label, (x1 + 3, y1 - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5 * scale, (0, 0, 0),
                        max(1, int(scale)), cv2.LINE_AA)
    label = f"oameni in cadru: {people}"
    cv2.rectangle(out, (0, 0), (int(330 * scale), int(44 * scale)), (0, 0, 0), -1)
    cv2.putText(out, label, (int(10 * scale), int(31 * scale)), cv2.FONT_HERSHEY_SIMPLEX, 0.85 * scale,
                (255, 255, 255), max(1, int(2 * scale)), cv2.LINE_AA)
    return out


class CameraPipeline:
    def __init__(self, cfg: dict):
        self.cfg = cfg
        self.id = cfg["id"]
        self.source = VideoSource(self.id, resolve_source(cfg["source"]), fps=cfg["fps"],
                                  start_s=cfg["start_s"], end_s=cfg["end_s"], loop=cfg["loop"])
        self.zones = load_zones(cfg.get("zones") or self.id)  # mai multe camere pot folosi aceleași zone
        self.tracker: PersonTracker | None = None
        self.jpeg: bytes | None = None
        self.jpeg_seq = 0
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
        self.source.restart()

    def info(self) -> dict:
        f = self.source.latest()
        return {
            "id": self.id, "name": self.cfg.get("name", self.id), "modules": self.cfg.get("modules", []),
            "running": self._thread.is_alive(), "error": self.error or self.source.error,
            "people": self.people, "proc_fps": round(self.proc_fps, 1),
            "pos_s": round(f.pos_s, 2) if f else None, "fps": self.source.fps,
            "start_s": self.cfg["start_s"], "end_s": self.cfg["end_s"],
            "blur_people": self.cfg["blur_people"], "credit": self.cfg.get("credit"),
            "video": f"/video/{self.id}",
        }

    def _run(self):
        cfg = self.cfg
        try:
            self.tracker = PersonTracker(cfg["model"], cfg["imgsz"], cfg["conf"])
        except Exception as e:  # noqa: BLE001
            self.error = f"modelul nu se încarcă: {e}"
            return
        min_dt = 1.0 / cfg["proc_fps"]
        last_seq, last_t, last_status = -1, 0.0, 0.0
        while not self._stop.is_set():
            f = self.source.latest()
            now = time.monotonic()
            if f is None or f.seq == last_seq or now - last_t < min_dt:
                time.sleep(0.005)
                continue
            dt = now - last_t
            last_seq, last_t = f.seq, now
            image = f.image
            if cfg.get("resize_to"):
                image = cv2.resize(image, tuple(cfg["resize_to"]), interpolation=cv2.INTER_AREA)
            tracks = self.tracker(image, f.gen)
            self.people = len(tracks)
            self.proc_fps = 0.8 * self.proc_fps + 0.2 * (1.0 / dt) if dt < 5 else 0.0
            out = draw(image, tracks, self.zones, cfg["blur_people"], self.people, cfg["blur_sigma"])
            sw = cfg["stream_width"]
            if sw and out.shape[1] > sw:
                out = cv2.resize(out, (sw, int(out.shape[0] * sw / out.shape[1])), interpolation=cv2.INTER_AREA)
            ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, cfg["jpeg_quality"]])
            if ok:
                self.jpeg, self.jpeg_seq = buf.tobytes(), self.jpeg_seq + 1
            if now - last_status >= STATUS_EVERY_S:
                last_status = now
                bus.publish("status", "camera", self.id, None, {
                    "people": self.people, "proc_fps": round(self.proc_fps, 1),
                    "pos_s": round(f.pos_s, 2), "gen": f.gen,
                })

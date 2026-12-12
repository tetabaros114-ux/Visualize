"""Surse video: fișier, webcam sau RTSP, citite într-un fir separat.

Fișierele rulează în buclă **la viteză reală**: cadrul i e afișat la momentul start + i/fps
(ceas de perete). Dacă procesarea rămâne în urmă, cadrele se sar (grab fără decodare), nu se
încetinește clipul. Ultimul cadru e mereu disponibil în `latest()`.
"""
import threading
import time
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np


@dataclass
class Frame:
    image: np.ndarray
    seq: int          # crește la fiecare cadru nou
    gen: int          # crește la fiecare buclă / repornire (tracker-ul se resetează)
    pos_s: float      # poziția în clip, în secunde (de scenă, după fps)
    wall: float       # time.time() când a fost citit


class VideoSource:
    def __init__(self, camera_id: str, source, fps=None, start_s=0.0, end_s=None, loop=True):
        self.camera_id = camera_id
        self.source = source
        self.is_live = isinstance(source, int) or (isinstance(source, str) and "://" in source)
        self.fps_override = fps
        self.start_s = float(start_s or 0)
        self.end_s = float(end_s) if end_s else None
        self.loop = loop
        self.fps = None
        self.error: str | None = None
        self._lock = threading.Lock()
        self._frame: Frame | None = None
        self._seq = 0
        self._gen = 0
        self._restart = threading.Event()
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name=f"src-{camera_id}", daemon=True)

    # --- API ---
    def start(self):
        if not self.is_live and not Path(self.source).exists():
            self.error = f"fișierul lipsește: {self.source}"
            return False
        self._thread.start()
        return True

    def stop(self):
        self._stop.set()

    def restart(self):
        """Repornește clipul de la start_s (folosit în prezentare)."""
        self._restart.set()

    def latest(self) -> Frame | None:
        with self._lock:
            return self._frame

    # --- interior ---
    def _open(self):
        cap = cv2.VideoCapture(self.source)
        if not cap.isOpened():
            raise RuntimeError(f"nu pot deschide sursa {self.source}")
        file_fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        self.fps = float(self.fps_override or file_fps)
        if not self.is_live and self.start_s > 0:
            cap.set(cv2.CAP_PROP_POS_FRAMES, round(self.start_s * self.fps))
        return cap

    def _publish(self, image, pos_s):
        with self._lock:
            self._seq += 1
            self._frame = Frame(image, self._seq, self._gen, pos_s, time.time())

    def _run(self):
        try:
            cap = self._open()
        except Exception as e:  # noqa: BLE001
            self.error = str(e)
            return
        if self.is_live:
            self._run_live(cap)
        else:
            self._run_file(cap)
        cap.release()

    def _run_live(self, cap):
        while not self._stop.is_set():
            ok, img = cap.read()
            if not ok:
                self.error = "camera nu mai trimite cadre"
                time.sleep(0.5)
                continue
            self.error = None
            self._publish(img, time.time())

    def _run_file(self, cap):
        period = 1.0 / self.fps
        t0 = time.monotonic()
        n = 0  # cadre consumate de la începutul buclei curente

        def rewind():
            nonlocal cap, t0, n
            if self.start_s > 0:
                cap.set(cv2.CAP_PROP_POS_FRAMES, round(self.start_s * self.fps))
            else:
                cap.release()
                cap = self._open()
            t0, n = time.monotonic(), 0
            with self._lock:
                self._gen += 1

        while not self._stop.is_set():
            if self._restart.is_set():
                self._restart.clear()
                rewind()
            pos_s = self.start_s + n * period
            if self.end_s is not None and pos_s >= self.end_s:
                if not self.loop:
                    break
                rewind()
                continue
            target = t0 + n * period
            now = time.monotonic()
            if now < target:
                time.sleep(min(target - now, 0.05))
                continue
            if now - target > period:  # suntem în urmă: sărim cadrul fără să-l decodăm
                ok = cap.grab()
                n += 1
            else:
                ok, img = cap.read()
                n += 1
                if ok:
                    self._publish(img, pos_s)
            if not ok:  # sfârșitul clipului
                if not self.loop:
                    break
                rewind()

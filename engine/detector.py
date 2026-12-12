"""YOLO26 (clasa person) + ByteTrack, câte o instanță pe cameră (fiecare are tracker-ul ei)."""
import threading
from dataclasses import dataclass

import numpy as np
import torch
from ultralytics import YOLO

from .config import MODELS

DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"
# GPU-ul Apple nu iubește inferențe simultane din mai multe fire: le punem la rând.
_INFER_LOCK = threading.Lock()


@dataclass
class Track:
    track_id: int | None
    box: tuple[float, float, float, float]  # x1, y1, x2, y2 în pixelii cadrului
    conf: float

    @property
    def foot(self) -> tuple[float, float]:
        """Punctul de jos-centru al chenarului (unde stă omul)."""
        x1, _, x2, y2 = self.box
        return ((x1 + x2) / 2, y2)


class PersonTracker:
    def __init__(self, model="yolo26s.pt", imgsz=960, conf=0.25):
        self.model = YOLO(str(MODELS / model))
        self.imgsz = imgsz
        self.conf = conf
        self._gen = None

    def __call__(self, image: np.ndarray, gen: int) -> list[Track]:
        persist = gen == self._gen  # buclă nouă / repornire → tracker nou
        self._gen = gen
        with _INFER_LOCK:
            res = self.model.track(
                image, persist=persist, classes=[0], conf=self.conf, imgsz=self.imgsz,
                device=DEVICE, tracker="bytetrack.yaml", verbose=False,
            )[0]
        boxes = res.boxes
        if boxes is None or len(boxes) == 0:
            return []
        xyxy = boxes.xyxy.cpu().numpy()
        confs = boxes.conf.cpu().numpy()
        ids = boxes.id.int().cpu().tolist() if boxes.id is not None else [None] * len(xyxy)
        return [Track(i, tuple(map(float, b)), float(c)) for i, b, c in zip(ids, xyxy, confs)]

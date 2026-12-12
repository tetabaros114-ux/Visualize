"""YOLO26 (clasa person) + ByteTrack, câte o instanță pe cameră (fiecare are tracker-ul ei).

`TiledPersonDetector` e varianta pentru mulțimi (camerele cu `tiles` în cameras.json): fără
tracking, cadrul întreg + bucăți suprapuse, ca oamenii mici și înghesuiți să fie văzuți mai bine.
"""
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


def _iou_ios(a, b) -> tuple[float, float]:
    """(intersecție / reuniune, intersecție / chenarul mai mic) pentru două chenare x1, y1, x2, y2."""
    iw = min(a[2], b[2]) - max(a[0], b[0])
    ih = min(a[3], b[3]) - max(a[1], b[1])
    if iw <= 0 or ih <= 0:
        return 0.0, 0.0
    inter = iw * ih
    aa, ab = (a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])
    return inter / (aa + ab - inter), inter / max(1e-9, min(aa, ab))


def merge_tiled(dets: list[tuple], iou_same: float = 0.6, ios_cut: float = 0.7, ios_cut_pair: float = 0.3) -> list[tuple]:
    """Adună detecțiile din mai multe treceri (cadrul întreg + bucăți) fără dubluri.

    dets: (chenar, conf, sursă, tăiat), unde `tăiat` = chenarul atinge o margine interioară a
    bucății lui (omul continuă în bucata vecină). Două chenare din aceeași trecere nu se ating
    între ele (modelul le-a separat deja; în mulțime oamenii chiar se suprapun). Între treceri:
      - aproape același chenar (IoU > iou_same) → rămâne cel cu încrederea mai mare;
      - un chenar tăiat, acoperit în proporție > ios_cut de un chenar din altă trecere → dispare;
      - două chenare tăiate din bucăți vecine care se suprapun (> ios_cut_pair din cel mic) →
        același om văzut pe jumătate din fiecare parte: se unesc.
    """
    out: list[list] = []
    for box, conf, src, cut in sorted(dets, key=lambda d: (d[3], -d[1])):  # întregi întâi, apoi tăiate
        dup = False
        for o in out:
            if o[2] == src:
                continue
            iou, ios = _iou_ios(box, o[0])
            if iou > iou_same or (cut and ios > ios_cut):
                dup = True
            elif cut and o[3] and ios > ios_cut_pair:
                o[0] = (min(box[0], o[0][0]), min(box[1], o[0][1]), max(box[2], o[0][2]), max(box[3], o[0][3]))
                o[1] = max(o[1], conf)
                dup = True
            if dup:
                break
        if not dup:
            out.append([box, conf, src, cut])
    return [(o[0], o[1]) for o in out]


class TiledPersonDetector:
    """Persoane într-o mulțime: YOLO pe cadrul întreg + pe `cols × rows` bucăți suprapuse, într-un
    singur lot. Fără ID-uri (în mulțimea deasă track-urile nu țin): întoarce `Track(None, …)`."""

    def __init__(self, model="yolo26s.pt", imgsz=960, conf=0.25, tiles=(2, 2), overlap=0.2, full_frame=True,
                 min_width=0, roi=None):
        self.model = YOLO(str(MODELS / model))
        self.imgsz = imgsz
        self.conf = conf
        self.cols, self.rows = int(tiles[0]), int(tiles[1])
        self.overlap = float(overlap)
        self.full_frame = bool(full_frame)
        self.min_width = int(min_width)  # cadrele mai înguste nu se împart
        # (x1, y1, x2, y2) ca fracții din cadru: bucățile se taie doar din dreptunghiul ăsta (unde e zona
        # de mulțime), deci aceleași `cols × rows` bucăți măresc mai mult oamenii care contează
        self.roi = tuple(float(v) for v in roi) if roi else None

    def _tiles(self, w: int, h: int) -> list[tuple[int, int, int, int]]:
        """Bucățile (x1, y1, x2, y2): fiecare cu `overlap` din latura ei peste vecină."""
        tw = int(round(w / (self.cols - (self.cols - 1) * self.overlap)))
        th = int(round(h / (self.rows - (self.rows - 1) * self.overlap)))
        xs = [round(i * (w - tw) / max(1, self.cols - 1)) for i in range(self.cols)]
        ys = [round(j * (h - th) / max(1, self.rows - 1)) for j in range(self.rows)]
        return [(x, y, min(w, x + tw), min(h, y + th)) for y in ys for x in xs]

    def __call__(self, image: np.ndarray, gen: int = 0) -> list[Track]:
        h, w = image.shape[:2]
        if w < self.min_width or self.cols * self.rows <= 1:
            regions = [(0, 0, w, h)]
        else:
            if self.roi:
                rx1, ry1 = int(self.roi[0] * w), int(self.roi[1] * h)
                rx2, ry2 = int(round(self.roi[2] * w)), int(round(self.roi[3] * h))
                tiles = [(x1 + rx1, y1 + ry1, x2 + rx1, y2 + ry1) for x1, y1, x2, y2 in self._tiles(rx2 - rx1, ry2 - ry1)]
            else:
                tiles = self._tiles(w, h)
            regions = ([(0, 0, w, h)] if self.full_frame else []) + tiles
        crops = [image[y1:y2, x1:x2] for x1, y1, x2, y2 in regions]
        with _INFER_LOCK:
            results = self.model.predict(crops, classes=[0], conf=self.conf, imgsz=self.imgsz,
                                         device=DEVICE, verbose=False, max_det=1000)
        dets = []
        for src, ((rx1, ry1, rx2, ry2), res) in enumerate(zip(regions, results)):
            if res.boxes is None or len(res.boxes) == 0:
                continue
            for b, c in zip(res.boxes.xyxy.cpu().numpy(), res.boxes.conf.cpu().numpy()):
                box = (float(b[0]) + rx1, float(b[1]) + ry1, float(b[2]) + rx1, float(b[3]) + ry1)
                m = 3.0  # px: chenarul atinge o margine a bucății care nu e și marginea cadrului
                cut = ((rx1 > 0 and box[0] - rx1 < m) or (rx2 < w and rx2 - box[2] < m)
                       or (ry1 > 0 and box[1] - ry1 < m) or (ry2 < h and ry2 - box[3] < m))
                dets.append((box, float(c), src, cut))
        return [Track(None, box, conf) for box, conf in merge_tiled(dets)]


class PoseEstimator:
    """YOLO26-pose pe cadrul întreg (pentru regula de cădere din `safety`): pentru fiecare om
    (chenar, încredere, 17 puncte COCO ca [x, y, încredere]). Fără tracking."""

    def __init__(self, model="yolo26n-pose.pt", imgsz=960, conf=0.2):
        self.model = YOLO(str(MODELS / model))
        self.imgsz = imgsz
        self.conf = conf

    def __call__(self, image: np.ndarray) -> list[tuple]:
        with _INFER_LOCK:
            res = self.model.predict(image, conf=self.conf, imgsz=self.imgsz, device=DEVICE, verbose=False)[0]
        if res.boxes is None or len(res.boxes) == 0 or res.keypoints is None:
            return []
        xyxy = res.boxes.xyxy.cpu().numpy()
        confs = res.boxes.conf.cpu().numpy()
        kps = res.keypoints.data.cpu().numpy()
        return [(tuple(map(float, b)), float(c), k) for b, c, k in zip(xyxy, confs, kps)]

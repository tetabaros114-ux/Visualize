"""Încărcarea configurării: config/cameras.json și config/zones/<camera_id>.json."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "config"
MODELS = ROOT / "models"

# valori implicite pentru fiecare cameră (se pot suprascrie în cameras.json)
CAMERA_DEFAULTS = {
    "start_s": 0.0,
    "end_s": None,
    "loop": True,
    "fps": None,            # None = fps-ul din fișier
    "proc_fps": 10,         # câte cadre pe secundă trec prin YOLO
    "model": "yolo26s.pt",
    "imgsz": 960,
    "conf": 0.25,
    "blur_people": False,   # modul de blur al comutatorului „Blur”: False (camera n-are) | "heads" | "full" | "boxes"
    "blur_on": False,       # starea comutatorului la pornire (implicit oprit)
    "blur_sigma": 0.015,    # blurul puternic ("full" și capetele la "heads"): sigma, ca fracție din lățimea cadrului
    "blur_light_sigma": 0.0035,  # "heads": blurul ușor pe tot cadrul (fracție din lățime)
    "blur_head_frac": 0.30,      # "heads": capul = partea de sus a chenarului (fracție din înălțime)
    "blur_hold_s": 0.7,          # "heads": capul rămâne blurat atât după ce YOLO pierde omul
    # mulțimi: detector pe bucăți, fără tracking. None = [2, 2] dacă singurul modul al camerei e `crowd`
    "tiles": None,              # [coloane, rânduri]; false / [1, 1] = fără bucăți
    "tile_overlap": 0.2,        # cât se suprapun bucățile vecine (fracție din latura bucății)
    "tile_full_frame": True,    # plus o trecere pe cadrul întreg (oamenii mari, tăiați de marginile bucăților)
    "tile_min_width": 1280,     # sub lățimea asta cadrul nu se mai împarte („tiling pe cadre mari”)
    "tile_roi": None,           # [x1, y1, x2, y2] ca fracții din cadru: bucățile se taie doar de acolo (zona de mulțime)
    "detect_every": 1,          # detectorul pe bucăți rulează o dată la atâtea cadre procesate (fluxul rămâne fluid)
    "stream_width": 1280,   # lățimea fluxului MJPEG
    "jpeg_quality": 75,
    "resize_to": None,      # [w, h]: cadrele se micșorează la rezoluția asta (ex. 4K → 1080p)
}


def load_cameras() -> dict[str, dict]:
    data = json.loads((CONFIG / "cameras.json").read_text())
    cams = {}
    for c in data["cameras"]:
        cfg = {**CAMERA_DEFAULTS, **c}
        cams[cfg["id"]] = cfg
    return cams


def resolve_source(source):
    """0 / "1" → index de webcam; rtsp://… → URL; altfel cale relativă la rădăcina repo-ului."""
    if isinstance(source, int) or (isinstance(source, str) and source.isdigit()):
        return int(source)
    if isinstance(source, str) and "://" in source:
        return source
    p = Path(source).expanduser()
    return str(p if p.is_absolute() else ROOT / p)


def load_zones(camera_id: str) -> dict | None:
    path = CONFIG / "zones" / f"{camera_id}.json"
    return json.loads(path.read_text()) if path.exists() else None

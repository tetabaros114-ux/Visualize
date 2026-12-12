"""Densitatea mulțimii pe clipul unei camere `crowd`, cu câteva variante de detector, într-un tabel.

    engine/.venv/bin/python -m engine.tools.eval_crowd [cam_crowd]

Nu există numărătoare de mână pentru mulțime: tabelul arată ce vede YOLO („cel puțin X”), cât
costă fiecare variantă și ce nivel ar ieși. Varianta din cameras.json e marcată cu *.
"""
import argparse
import time

import numpy as np

from .. import pipeline as P
from ..config import load_cameras
from . import run_clip


def one(camera_id: str, cam_over: dict, zone_over: dict | None = None) -> dict:
    """O rulare a clipului cu parametrii camerei / ai zonei suprascriși (detecție pe fiecare cadru)."""
    cams = load_cameras()
    orig_zs, orig_cams = P.ZoneSet.from_dict, run_clip.load_cameras

    def patched(d, cid=""):
        zs = orig_zs(d, cid)
        zs.params = {**zs.params, **(zone_over or {})}
        return zs
    P.ZoneSet.from_dict = staticmethod(patched)
    run_clip.load_cameras = lambda: {**cams, camera_id: {**cams[camera_id], **cam_over, "detect_every": 1}}
    try:
        t0 = time.time()
        r = run_clip.run(camera_id)
        wall = time.time() - t0
    finally:
        run_clip.load_cameras, P.ZoneSet.from_dict = orig_cams, orig_zs
    ev = [e["data"] for e in r["events"] if e["module"] == "crowd"]
    return {"dens": np.array([d["density"] for d in ev if d["density"] is not None]),
            "people": np.array([d["people"] for d in ev]),
            "levels": {lv: sum(1 for d in ev if d["level"] == lv) for lv in ("green", "yellow", "red")},
            "ms": 1000 * wall / max(1, r["frames"]), "area": ev[-1]["area_m2"] if ev else None}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("camera", nargs="?", default="cam_crowd")
    a = ap.parse_args()
    cfg = load_cameras()[a.camera]
    variants = [
        ("* din cameras.json", {}, None),
        ("la fel, punctul de la sol = josul chenarului", {}, {"foot_from_head": None}),
        ("s, bucăți 2×2 + cadrul întreg", {"model": "yolo26s.pt", "tiles": [2, 2]}, None),
        ("s, fără bucăți (doar cadrul întreg)", {"model": "yolo26s.pt", "tiles": [1, 1]}, None),
    ]
    print(f"== {a.camera}: {cfg['source']} {cfg['start_s']}–{cfg['end_s']} s, model {cfg['model']}, bucăți {cfg.get('tiles')}")
    print(f"{'variantă':46s} {'oameni în zonă':>16s} {'densitate (oameni/m²)':>24s} {'nivel (evenimente)':>20s} {'ms/cadru':>9s}")
    area = None
    for name, cam_over, zone_over in variants:
        r = one(a.camera, cam_over, zone_over)
        if not len(r["dens"]):
            print(f"{name:46s}  (fără evenimente crowd: lipsește zona sau area_m2)")
            continue
        area = r["area"]
        lv = ", ".join(f"{k} {v}" for k, v in r["levels"].items() if v)
        print(f"{name:46s} {np.median(r['people']):7.0f} ({r['people'].min()}–{r['people'].max()}) "
              f"{np.median(r['dens']):12.2f} ({r['dens'].min():.2f}–{r['dens'].max():.2f}) {lv:>20s} {r['ms']:9.0f}")
    print(f"suprafața zonei: {area} m²")


if __name__ == "__main__":
    main()

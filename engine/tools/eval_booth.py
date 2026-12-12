"""Compară modulul booth cu cifrele corecte: cam_booth (Blender) și cam_booth_test (CAVIAR).

    engine/.venv/bin/python -m engine.tools.eval_booth
"""
import csv
import json

import numpy as np

from ..config import ROOT
from .run_clip import run


def gt_booth_busy():
    folder = ROOT / "data/sintetic/booth_busy"
    ev = list(csv.DictReader(open(folder / "events.csv")))
    stops = [r["id"] for r in ev if r["event"].startswith("stop")]
    enters = [r["id"] for r in ev if r["event"].startswith("enter")]
    strip = json.load(open(folder / "strip_counts.json"))["distinct_people_in_measured_strip_0_20s"]
    frames = json.load(open(folder / "ground_truth_per_frame.json"))["frames"]
    dwell = {}
    for f in frames:
        for p in f["people"]:
            if p["id"] in stops + enters and (p.get("in_stop_zone") or p.get("in_customer_area")):
                dwell[p["id"]] = dwell.get(p["id"], 0) + 1 / 24
    return {"passersby": strip, "stopped": f"{len(stops) + len(enters)} ({len(stops)})", "entered": len(enters),
            "avg_dwell_s": round(float(np.mean(list(dwell.values()))), 1)}


def main():
    cases = [("cam_booth", gt_booth_busy()),
             ("cam_booth_test", {"passersby": "≥1", "stopped": "1 (1)", "entered": 1, "avg_dwell_s": "?"})]
    print("opriri = funnel (oprit în front sau intrat); în paranteză doar opririle din front")
    print(f"{'cameră':16s} {'':8s} {'trecători':>10s} {'opriri':>7s} {'intrări':>8s} {'timp mediu':>11s}")
    for cam, gt in cases:
        r = run(cam)
        ev = [e for e in r["events"] if e["module"] == "booth"]
        d = ev[-1]["data"] if ev else {}
        stopped = f"{d.get('stopped', '-')} ({d.get('stopped_front_only', '-')})"
        print(f"{cam:16s} {'engine':8s} {d.get('passersby', '-'):>10} {stopped:>7} "
              f"{d.get('entered', '-'):>8} {str(d.get('avg_dwell_s', '-')) + ' s':>11}")
        print(f"{'':16s} {'corect':8s} {gt['passersby']:>10} {gt['stopped']:>7} {gt['entered']:>8} "
              f"{str(gt['avg_dwell_s']) + ' s':>11}")
        print(f"{'':16s} ({r['seconds']:.0f} s de clip; ultimul eveniment: stop_rate {d.get('stop_rate')}, "
              f"enter_rate {d.get('enter_rate')})")


if __name__ == "__main__":
    main()

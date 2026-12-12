"""Compară regula de zonă interzisă (modulul safety) cu cifrele corecte ale clipului Blender
`restricted_backstage` (cam_restricted): `intrusions.json` = cine intră în zonă și când.

    engine/.venv/bin/python -m engine.tools.eval_safety
    engine/.venv/bin/python -m engine.tools.eval_safety --snapshot /tmp/intrare.jpg   # salvează prima captură

O intrare a engine-ului e „prinsă” dacă e la cel mult `--tol` secunde după o intrare reală
(alerta vine mai târziu decât intrarea: pragul `restricted_seconds` + timpul până e confirmat omul).
"""
import argparse
import base64
import json

from ..config import ROOT
from .run_clip import run


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--camera", default="cam_restricted")
    ap.add_argument("--tol", type=float, default=3.0)
    ap.add_argument("--snapshot")
    a = ap.parse_args()
    gt = json.load(open(ROOT / "data/sintetic/restricted_backstage/intrusions.json"))
    real_in = sorted(e["time_s"] for e in gt["entries"])
    real_out = sorted(e["time_s"] for e in gt["exits"])
    r = run(a.camera)
    alerts = [e for e in r["events"] if e["module"] == "safety" and e["type"] == "alert"]
    entries = [e for e in alerts if e["data"]["event"] == "entry"]
    exits = [e for e in alerts if e["data"]["event"] == "exit"]
    thr = entries[0]["data"]["threshold_s"] if entries else None
    left, caught, false = list(real_in), [], []
    for e in entries:
        start = e["t"] - e["data"]["duration_s"]            # când a intrat omul, după engine
        near = [g for g in left if -0.5 <= start - g <= a.tol]
        if near:
            g = min(near, key=lambda g: abs(start - g))
            left.remove(g)
            caught.append((g, e["t"]))
        else:
            false.append(e["t"])
    metrics = [e for e in r["events"] if e["module"] == "safety" and e["type"] == "metric"]
    print(f"{a.camera}: {r['seconds']:.0f} s de clip, {r['frames']} cadre; prag restricted_seconds = {thr} s")
    print(f"  intrări corecte : {len(real_in)} la {[round(t, 1) for t in real_in]}")
    print(f"  alerte engine   : {len(entries)} la {[e['t'] for e in entries]} (oamenii {[e['data']['track_id'] for e in entries]})")
    print(f"  prinse          : {len(caught)} din {len(real_in)}; întârzierea alertei față de intrare: "
          f"{[round(t - g, 1) for g, t in caught]} s")
    print(f"  alerte false    : {len(false)} {false}")
    print(f"  intrări ratate  : {len(left)} {[round(t, 1) for t in left]}")
    print(f"  ieșiri corecte  : {len(real_out)} la {[round(t, 1) for t in real_out]}")
    print(f"  ieșiri engine   : {len(exits)} la {[e['t'] for e in exits]} (durate {[e['data']['duration_s'] for e in exits]} s)")
    print(f"  capturi         : {sum(1 for e in entries if e['data'].get('snapshot'))} din {len(entries)} intrări, "
          f"blurate: {sum(1 for e in entries if e['data'].get('blurred'))}; "
          f"cei mai mulți oameni în zonă deodată: {max((m['data']['people'] for m in metrics), default=0)}")
    if a.snapshot and entries and entries[0]["data"].get("snapshot"):
        open(a.snapshot, "wb").write(base64.b64decode(entries[0]["data"]["snapshot"].split(",", 1)[1]))
        print(f"  prima captură   : {a.snapshot}")


if __name__ == "__main__":
    main()

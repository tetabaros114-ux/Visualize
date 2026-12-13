"""Rulează o cameră pe clipul ei, cadru cu cadru (fără ceas: mai repede decât timpul real),
cu exact același Processor ca serverul, și strânge evenimentele. Opțional salvează video adnotat.

    engine/.venv/bin/python -m engine.tools.run_clip cam_queue_many
    engine/.venv/bin/python -m engine.tools.run_clip cam_queue_many --video /tmp/out.mp4 --json /tmp/ev.json
"""
import argparse
import json
import time
from collections import defaultdict

import cv2

from ..config import load_cameras, resolve_source
from ..pipeline import Processor


def run(camera_id: str, seconds: float | None = None, video: str | None = None, proc_fps: float | None = None,
        start: float | None = None, end: float | None = None, on_frame=None, cfg_over: dict | None = None):
    """start / end (secunde în clip) suprascriu start_s / end_s din cameras.json.
    `on_frame(frame, t, ft, out, proc)` (opțional, pentru engine/tools/eval_all.py): chemată după fiecare
    cadru procesat, cu numărul cadrului din fișier (de la 1), cadrul adnotat și Processor-ul; cu ea,
    cadrele se și desenează. `cfg_over` suprascrie setări ale camerei doar pentru rularea asta."""
    cfg = {**load_cameras()[camera_id], **(cfg_over or {})}
    if start is not None:
        cfg["start_s"] = start
    if end is not None:
        cfg["end_s"] = end
    events: list[dict] = []

    def emit(type_, module, zone_id, data):
        ev = {"type": type_, "module": module, "camera_id": camera_id, "zone_id": zone_id,
              "t": round(cur_t, 2), "frame": i, "data": data}
        events.append(ev)
        return ev

    proc = Processor(cfg, emit)
    cap = cv2.VideoCapture(resolve_source(cfg["source"]))
    fps = float(cfg.get("fps") or cap.get(cv2.CAP_PROP_FPS) or 25)
    start = float(cfg.get("start_s") or 0)
    if start:
        cap.set(cv2.CAP_PROP_POS_FRAMES, round(start * fps))
    step = max(1, round(fps / (proc_fps or cfg["proc_fps"])))
    end = cfg.get("end_s") or (start + seconds if seconds else None)
    writer, n, i, t0 = None, 0, 0, time.time()
    cur_t = start
    while True:
        ok, img = cap.read()
        if not ok:
            break
        cur_t = start + i / fps
        i += 1
        if end is not None and cur_t >= end:
            break
        if (i - 1) % step:
            continue
        _ft, out = proc.process(img, cur_t, time.time(), 0, render=video is not None or on_frame is not None)
        n += 1
        if on_frame is not None:
            proc.raw_image = img   # cadrul sursei, neatins (eval_all verifică pe el blurul, pe cifre)
            on_frame(i, cur_t, _ft, out, proc)
        if video:
            if writer is None:
                h, w = out.shape[:2]
                writer = cv2.VideoWriter(video, cv2.VideoWriter_fourcc(*"mp4v"), fps / step, (w, h))
            writer.write(out)
    if writer:
        writer.release()
    return {"events": events, "frames": n, "seconds": cur_t - start, "wall_s": time.time() - t0,
            "processor": proc}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("camera_id")
    ap.add_argument("--seconds", type=float)
    ap.add_argument("--video")
    ap.add_argument("--json")
    ap.add_argument("--start", type=float)
    ap.add_argument("--end", type=float)
    a = ap.parse_args()
    r = run(a.camera_id, a.seconds, a.video, start=a.start, end=a.end)
    print(f"{r['frames']} cadre procesate, {r['seconds']:.1f} s de clip în {r['wall_s']:.1f} s")
    last = defaultdict(dict)
    for ev in r["events"]:
        last[(ev["module"], ev["zone_id"])] = ev
    for (module, zone), ev in sorted(last.items(), key=lambda kv: (kv[0][0], str(kv[0][1]))):
        print(f"  {module:8s} {str(zone):12s} {json.dumps(ev['data'], ensure_ascii=False)}")
    if a.json:
        json.dump(r["events"], open(a.json, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

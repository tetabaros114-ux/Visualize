"""Clipurile sursă pentru modul LIVE al site-ului public: aceleași cadre pe care le procesează
engine-ul, cu aceiași timpi, ca `t_clip` din mesajele `frame` să fie `video.currentTime`.

    engine/.venv/bin/python -m engine.tools.export_clips [--cameras a,b] [--out web/public/clips]

Pentru fiecare cameră: cadrele [start_s, end_s) ale sursei, puse la fps-ul engine-ului (clipurile
Blender sunt scrise la 30 fps, dar rulează la 24), H.264, fără sunet, cadru-cheie la 1 s, cel mult
20 MB. Scrie `<out>/<camera_id>.mp4` și `<out>/index.json`.

Camerele cu oameni reali (`blur_people`): implicit clipul iese CU blurul engine-ului în el (capete +
blur ușor), pentru că ajunge pe un site public; `--real-people raw` îl lasă neblurat, `skip` îl sare.
Clipurile nu intră în git."""
import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

import cv2

from ..config import load_cameras, resolve_source

ROOT = Path(__file__).resolve().parents[2]
MAX_MB = 20.0


def ffmpeg_writer(path: Path, w: int, h: int, fps: float, out_w: int, crf: int):
    out_h = int(round(h * out_w / w / 2) * 2)
    gop = max(1, int(round(fps)))
    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}",
           "-r", f"{fps}", "-i", "-", "-an", "-vf", f"scale={out_w}:{out_h}", "-c:v", "libx264", "-preset", "veryfast",
           "-crf", str(crf), "-pix_fmt", "yuv420p", "-g", str(gop), "-keyint_min", str(gop), "-sc_threshold", "0",
           "-movflags", "+faststart", str(path)]
    return subprocess.Popen(cmd, stdin=subprocess.PIPE), out_h


def export(cfg: dict, out: Path, real_people: str, width: int, crf: int) -> dict | None:
    cid = cfg["id"]
    src = resolve_source(cfg["source"])
    cap = cv2.VideoCapture(src)
    if not cap.isOpened():
        print(f"{cid}: sursa nu se deschide ({cfg['source']})")
        return None
    fps = float(cfg.get("fps") or cap.get(cv2.CAP_PROP_FPS) or 25.0)
    start_s, end_s = float(cfg.get("start_s") or 0.0), cfg.get("end_s")
    if start_s > 0:
        cap.set(cv2.CAP_PROP_POS_FRAMES, round(start_s * fps))
    blur = bool(cfg.get("blur_people")) and real_people == "blur"
    proc = None
    if blur:   # blurul engine-ului, cu detectorul și setările camerei
        from ..pipeline import Processor  # noqa: PLC0415
        proc = Processor({**cfg, "modules": [], "debug": False, "blur_on": True}, emit=lambda *a, **k: None)
        proc.want_plain = True
    n, writer, out_h, size = 0, None, 0, None
    path = out / f"{cid}.mp4"
    t0 = time.time()
    while True:
        pos_s = start_s + n / fps
        if end_s is not None and pos_s >= float(end_s):
            break
        ok, img = cap.read()
        if not ok:
            break
        if cfg.get("resize_to"):
            img = cv2.resize(img, tuple(cfg["resize_to"]), interpolation=cv2.INTER_AREA)
        if size is None:
            size = (img.shape[1], img.shape[0])
            writer, out_h = ffmpeg_writer(path, size[0], size[1], fps, min(width, size[0]) // 2 * 2, crf)
        if proc is not None:
            proc.process(img, pos_s, time.time(), 0, render=True)
            img = proc.last_plain
        writer.stdin.write(img.tobytes())
        n += 1
    cap.release()
    if writer is None:
        print(f"{cid}: niciun cadru")
        return None
    writer.stdin.close()
    if writer.wait() != 0:
        print(f"{cid}: ffmpeg a dat eroare")
        return None
    mb = path.stat().st_size / 1e6
    print(f"{cid}: {n} cadre, {n / fps:.2f} s la {fps:g} cadre/s, {mb:.1f} MB"
          f"{', cu blur' if blur else ''} ({time.time() - t0:.0f} s)")
    return {"url": f"/clips/{cid}.mp4", "duration_s": round(n / fps, 3), "fps": fps, "frames": n,
            "width": min(width, size[0]) // 2 * 2, "height": out_h, "frame_size": list(size),
            "start_s": start_s, "end_s": end_s, "blurred": blur, "mb": round(mb, 2)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cameras", default="cam_queue_demo,cam_queue_many,cam_booth,cam_crowd,cam_restricted")
    ap.add_argument("--out", default=str(ROOT / "web" / "public" / "clips"))
    ap.add_argument("--real-people", choices=("blur", "raw", "skip"), default="blur")
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--crf", type=int, default=27)
    a = ap.parse_args()
    cams = load_cameras()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    index_path = out / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {"cameras": {}}
    for cid in [c.strip() for c in a.cameras.split(",") if c.strip()]:
        cfg = cams.get(cid)
        if cfg is None:
            print(f"{cid}: nu e în cameras.json")
            continue
        if cfg.get("blur_people") and a.real_people == "skip":
            print(f"{cid}: oameni reali, sărit")
            continue
        crf = a.crf
        while True:
            info = export(cfg, out, a.real_people, a.width, crf)
            if info is None or info["mb"] <= MAX_MB or crf >= 40:
                break
            crf += 3   # prea mare: mai comprimat, aceiași timpi
        if info is not None:
            index["cameras"][cid] = info
    index["updated"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    index_path.write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n")
    print(f"index: {index_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

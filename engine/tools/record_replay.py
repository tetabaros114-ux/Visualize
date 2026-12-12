"""Înregistrează demo-ul pentru versiunea „replay” a site-ului (merge fără engine și fără Mac).

E un client al engine-ului care rulează: GET /cameras, WebSocket /ws, GET /video/{id} (MJPEG),
POST /cameras/{id}/restart și POST /blur. Nu importă nimic din engine și nu îi schimbă codul.

Pentru fiecare cameră care rulează:
  1. repornește camera (clipul de la `start_s`, totalurile modulelor de la zero);
  2. înregistrează bucle întregi ale clipului: până la prima limită de buclă de după `--min-s`
     (30 s), cel mult `--max-s` (60 s); limitele se văd în evenimentele de stare (`gen`, `pos_s`);
  3. scrie video-ul cu chenare și zone (H.264, cel mult 1280 px lățime, fără sunet) și toate
     evenimentele camerei, cu `t` = secunde de la începutul video-ului.

Rezultatul, în web/public/replay/ (aceleași căi ca la engine, ca site-ul să nu știe diferența):
  cameras                  lista camerelor, ca GET /cameras, plus `replay` (durata, fișierele)
  <camera_id>/video.mp4    fluxul înregistrat
  <camera_id>/events.json  { camera_id, t0, duration_s, events: [{ t, type, module, zone_id, data }] }
  video/<camera_id>        primul cadru (JPEG): ce primește un <img src=".../video/<id>">
  ops/capture/<id>         capturile alertelor (dacă există), ca GET /ops/capture/{id}
  alert-snapshots/<id>.jpg cadrul de la intrare al fiecărei alerte (GET /alerts/{id}/snapshot); cele
                           neblurate de la camere cu oameni reali nu se iau (decât cu --real-people raw)
  history, alerts, system  răspunsurile engine-ului la GET /history, /alerts și /system din momentul
                           înregistrării (datele platformei organizatorului; web/lib/replay.ts le mută
                           în prezent). Lipsesc dacă engine-ul care rulează nu are încă aceste endpoint-uri.

Camerele cu oameni reali (`blur_people` în cameras.json): implicit video-ul se înregistrează CU blur
(`--real-people blur`), pentru că ajunge pe un site public; `raw` = fără blur, `skip` = fără video
(doar evenimentele). Starea comutatorului „Blur” e pusă la loc la sfârșit.

Rulare (engine-ul trebuie să fie pornit; durează cam un minut):
    engine/.venv/bin/python -m engine.tools.record_replay
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

from websockets.sync.client import connect

ROOT = Path(__file__).resolve().parents[2]
SKIP_START_S = 0.15   # după repornire: cadrul și evenimentele aflate deja în lucru sunt de dinainte
BOUNDARY_TOL_S = 0.25  # o limită de buclă cu atât sub --min-s tot se acceptă
SNAPSHOTS = ("history", "alerts", "system")  # endpoint-uri salvate întregi, ca fișiere


def _get(url: str, timeout: float = 10):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return r.read()


def _post(url: str, body: dict | None = None):
    req = urllib.request.Request(url, method="POST", data=json.dumps(body or {}).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read() or b"null")


class Events(threading.Thread):
    """Toate evenimentele de pe /ws, în ordinea sosirii."""

    def __init__(self, url: str):
        super().__init__(daemon=True)
        self.url, self.items, self.stop, self.error = url, [], threading.Event(), None

    def run(self):
        try:
            with connect(self.url, max_size=None) as ws:
                while not self.stop.is_set():
                    try:
                        self.items.append(json.loads(ws.recv(timeout=1)))
                    except TimeoutError:
                        continue
        except Exception as e:  # noqa: BLE001
            self.error = e


class Frames(threading.Thread):
    """Cadrele unui flux MJPEG, scrise pe disc, cu momentul sosirii."""

    def __init__(self, url: str, folder: Path):
        super().__init__(daemon=True)
        self.url, self.folder, self.items = url, folder, []
        self.stop, self.error, self.keep_from = threading.Event(), None, float("inf")
        folder.mkdir(parents=True, exist_ok=True)

    def run(self):
        try:
            with urllib.request.urlopen(self.url, timeout=15) as r:
                while not self.stop.is_set():
                    size = None
                    while True:
                        line = r.readline()
                        if not line:
                            return
                        line = line.strip()
                        if line.lower().startswith(b"content-length:"):
                            size = int(line.split(b":")[1])
                        elif not line and size is not None:
                            break
                    jpg, t = r.read(size), time.time()
                    if t >= self.keep_from:
                        path = self.folder / f"{len(self.items):06d}.jpg"
                        path.write_bytes(jpg)
                        self.items.append((t, path))
        except Exception as e:  # noqa: BLE001
            if not self.stop.is_set():
                self.error = e


class Take:
    """O cameră: de la repornire până la sfârșitul ultimei bucle întregi."""

    def __init__(self, info: dict, min_s: float, max_s: float):
        self.info, self.id = info, info["id"]
        self.start_s = float(info.get("start_s") or 0)
        self.min_s, self.max_s = min_s, max_s
        self.gen_before = None
        self.restarted_at = None
        self.t0 = self.t_end = self.gen = None
        self.loops, self.seen = 0, 0

    def feed(self, events: list[dict]):
        """Evenimentele de stare ale camerei: de aici ies începutul (t0) și limitele de buclă."""
        for ev in events[self.seen:]:
            self.seen += 1
            if ev.get("module") != "camera" or ev.get("camera_id") != self.id or self.t_end is not None:
                continue
            d, ts = ev["data"], ev["ts"]
            if d.get("gen") is None or d.get("pos_s") is None:
                continue
            if self.restarted_at is None:
                self.gen_before = d["gen"]
                continue
            clip_start = ts - (d["pos_s"] - self.start_s)  # când era clipul la `start_s`
            if self.t0 is None:
                if ts > self.restarted_at and d["gen"] > self.gen_before:
                    self.t0, self.gen = max(clip_start, self.restarted_at), d["gen"]
            elif d["gen"] > self.gen:
                self.gen, self.loops = d["gen"], self.loops + 1
                if clip_start - self.t0 >= self.min_s - BOUNDARY_TOL_S:
                    self.t_end = min(clip_start, self.t0 + self.max_s)
        if self.t0 is not None and self.t_end is None and time.time() - self.t0 > self.max_s + 1:
            self.t_end = self.t0 + self.max_s  # clip mai lung decât --max-s: tăiat acolo

    @property
    def done(self) -> bool:
        return self.t_end is not None


def encode(frames: list[tuple[float, Path]], t0: float, t_end: float, out: Path, poster: Path, a) -> float:
    """Cadrele (cu momentul lor) → MP4 la cadență fixă. Întoarce durata video-ului."""
    times = [max(0.0, t - t0) for t, _ in frames]
    times[0] = 0.0  # primul cadru stă pe ecran de la 0
    lines = ["ffconcat version 1.0"]
    for i, (_, path) in enumerate(frames):
        nxt = times[i + 1] if i + 1 < len(frames) else t_end - t0
        lines += [f"file '{path}'", f"duration {max(nxt - times[i], 0.001):.4f}"]
    lines.append(f"file '{frames[-1][1]}'")  # ffconcat ține seama de ultima durată doar așa
    lst = frames[0][1].parent / "list.txt"
    lst.write_text("\n".join(lines))
    scale = f"scale='min({a.width},iw)':-2:flags=lanczos"
    subprocess.run(
        ["nice", "-n", "10", "ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-vf", f"fps={a.fps},{scale},format=yuv420p", "-t", f"{t_end - t0:.3f}",
         "-c:v", "libx264", "-preset", "veryslow", "-crf", str(a.crf), "-profile:v", "high",
         "-g", str(int(a.fps * 5)), "-movflags", "+faststart", "-an", str(out)], check=True)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(frames[0][1]), "-vf", scale, "-q:v", "6",
         "-f", "mjpeg", str(poster)], check=True)
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out)],
        check=True, capture_output=True, text=True)
    return float(probe.stdout.strip())


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--engine", default="http://127.0.0.1:8000")
    ap.add_argument("--out", default=str(ROOT / "web" / "public" / "replay"))
    ap.add_argument("--cameras", default="", help="doar aceste camere (id-uri cu virgulă); implicit toate cele care rulează")
    ap.add_argument("--min-s", type=float, default=30.0)
    ap.add_argument("--max-s", type=float, default=60.0)
    ap.add_argument("--fps", type=float, default=10.0, help="cadența video-ului (engine-ul procesează ~10 cadre/s)")
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--crf", type=int, default=36,
                    help="calitatea H.264: mai mare = fișier mai mic (30 = 10,7 MB la camera de mulțime, 36 = cam jumătate)")
    ap.add_argument("--real-people", choices=["blur", "raw", "skip"], default="blur",
                    help="video-ul camerelor cu oameni reali: cu blur (implicit), fără blur sau deloc")
    a = ap.parse_args()

    out = Path(a.out)
    only = {c for c in a.cameras.split(",") if c}
    cams = [c for c in json.loads(_get(a.engine + "/cameras")) if c["running"] and (not only or c["id"] in only)]
    if not cams:
        raise SystemExit("Nicio cameră nu rulează (sau niciuna dintre cele cerute).")
    real = {c["id"] for c in cams if c.get("blur_people")}
    no_video = real if a.real_people == "skip" else set()

    events = Events(a.engine.replace("http", "ws", 1) + "/ws")
    events.start()
    tmp = Path(tempfile.mkdtemp(prefix="vz_replay_"))
    takes = [Take(c, a.min_s, a.max_s) for c in cams]
    readers = {c["id"]: Frames(f"{a.engine}/video/{c['id']}", tmp / c["id"]) for c in cams if c["id"] not in no_video}
    blur_before = {c["id"]: bool(c.get("blur_on")) for c in cams if c["id"] in real}
    try:
        if a.real_people != "skip":
            for cid in real:  # blurul se vede în flux abia la cadrul următor: îl punem înainte de repornire
                _post(a.engine + "/blur", {"on": a.real_people == "blur", "camera_id": cid})
        for r in readers.values():
            r.start()
        deadline = time.time() + 5
        while time.time() < deadline and any(t.gen_before is None for t in takes):
            for t in takes:
                t.feed(events.items)
            time.sleep(0.05)
        missing = [t.id for t in takes if t.gen_before is None]
        if missing or events.error:
            raise SystemExit(f"Nu primesc starea camerelor pe /ws: {missing or events.error}")

        for t in takes:
            t.restarted_at = time.time()
            if t.id in readers:
                readers[t.id].keep_from = t.restarted_at
            _post(f"{a.engine}/cameras/{t.id}/restart")
        print(f"Am repornit {len(takes)} camere; înregistrez {a.min_s:.0f}–{a.max_s:.0f} s…", flush=True)

        deadline = time.time() + a.max_s + 15
        while not all(t.done for t in takes):
            if time.time() > deadline or events.error:
                raise SystemExit(f"Înregistrarea nu s-a încheiat: {[t.id for t in takes if not t.done]} {events.error or ''}")
            for t in takes:
                t.feed(events.items)
            time.sleep(0.05)
        time.sleep(0.3)  # ultimele evenimente dinaintea limitei pot sosi cu puțină întârziere
    finally:
        events.stop.set()
        for r in readers.values():
            r.stop.set()
        for cid, on in blur_before.items():
            try:
                _post(a.engine + "/blur", {"on": on, "camera_id": cid})
            except Exception as e:  # noqa: BLE001
                print(f"ATENȚIE: nu am putut pune la loc blurul pe {cid}: {e}")

    if not only and out.exists():
        shutil.rmtree(out)
    (out / "video").mkdir(parents=True, exist_ok=True)
    now_info = {c["id"]: c for c in json.loads(_get(a.engine + "/cameras"))}
    listing = {c["id"]: c for c in json.loads((out / "cameras").read_text())} if (out / "cameras").exists() else {}
    all_events = list(events.items)
    print(f"{'camera':<18}{'bucle':>12}{'durata':>9}{'cadre':>7}{'video':>10}{'evenimente':>12}{'JSON':>9}")
    for t in takes:
        folder = out / t.id
        if folder.exists():
            shutil.rmtree(folder)
        folder.mkdir(parents=True)
        dur, video, n_frames = t.t_end - t.t0, None, 0
        if t.id in readers:
            if readers[t.id].error:
                raise SystemExit(f"{t.id}: fluxul video s-a întrerupt: {readers[t.id].error}")
            frames = [(ts, p) for ts, p in readers[t.id].items if t.t0 + SKIP_START_S <= ts < t.t_end]
            if len(frames) < 10:
                raise SystemExit(f"{t.id}: doar {len(frames)} cadre înregistrate")
            n_frames = len(frames)
            dur = encode(frames, t.t0, t.t_end, folder / "video.mp4", out / "video" / t.id, a)
            video = f"/replay/{t.id}/video.mp4"
        evs = [{"t": round(e["ts"] - t.t0, 3), "type": e["type"], "module": e["module"],
                "zone_id": e.get("zone_id"), "data": e["data"]}
               for e in all_events
               if e.get("camera_id") == t.id and t.t0 + SKIP_START_S <= e["ts"] < t.t0 + dur]
        if t.id not in real or a.real_people == "raw":  # capturile alertelor (când există modulul safety)
            for e in evs:
                sid = e["data"].get("snapshot_id") if isinstance(e["data"], dict) else None
                if sid:
                    try:
                        (out / "ops" / "capture").mkdir(parents=True, exist_ok=True)
                        (out / "ops" / "capture" / sid).write_bytes(_get(f"{a.engine}/ops/capture/{sid}"))
                    except Exception as err:  # noqa: BLE001
                        print(f"  {t.id}: captura {sid} nu a putut fi luată ({err})")
        ev_file = folder / "events.json"
        ev_file.write_text(json.dumps(
            {"camera_id": t.id, "recorded_at": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t.t0)),
             "t0": round(t.t0, 3), "duration_s": round(dur, 3), "events": evs},
            ensure_ascii=False, separators=(",", ":")))
        info = dict(now_info.get(t.id, t.info), running=True, blur_on=False)
        info["replay"] = {
            "duration_s": round(dur, 3), "t0": round(t.t0, 3), "video": video,
            "poster": f"/replay/video/{t.id}" if video else None, "events": f"/replay/{t.id}/events.json",
            "loops": t.loops, "loop_s": round((t.t_end - t.t0) / t.loops, 2) if t.loops else None,
            "blurred": t.id in real and a.real_people == "blur",
        }
        listing[t.id] = info
        size = (folder / "video.mp4").stat().st_size / 1024 if video else 0
        loops = f"{t.loops} × {(t.t_end - t.t0) / t.loops:.1f} s" if t.loops else "tăiat"
        print(f"{t.id:<18}{loops:>12}{dur:>7.1f} s{n_frames:>7}{size:>7.0f} KB{len(evs):>12}{ev_file.stat().st_size / 1024:>6.0f} KB")
    (out / "cameras").write_text(json.dumps(list(listing.values()), ensure_ascii=False, separators=(",", ":")))
    for name in SNAPSHOTS:  # datele platformei organizatorului, așa cum le dă engine-ul acum
        try:
            data = json.loads(_get(f"{a.engine}/{name}"))
            (out / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
            print(f"{name:<18}salvat ({(out / name).stat().st_size / 1024:.0f} KB)")
            if name == "alerts":  # cadrul de la intrare al fiecărei alerte
                saved = 0
                for al in data.get("alerts", []):
                    if not al.get("snapshot_url") or (al.get("camera_id") in real and not al.get("blurred")
                                                      and a.real_people != "raw"):
                        continue
                    (out / "alert-snapshots").mkdir(parents=True, exist_ok=True)
                    (out / "alert-snapshots" / f"{al['id']}.jpg").write_bytes(_get(a.engine + al["snapshot_url"]))
                    saved += 1
                print(f"{'alert-snapshots':<18}{saved} din {len(data.get('alerts', []))} alerte")
        except Exception as err:  # noqa: BLE001
            print(f"{name:<18}lipsește: engine-ul nu răspunde la /{name} ({err})")
    shutil.rmtree(tmp, ignore_errors=True)
    total = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    print(f"Gata: {out} ({total / 1e6:.1f} MB).")
    if real and a.real_people == "blur":
        print(f"Camere cu oameni reali, înregistrate cu blur: {', '.join(sorted(real))} (vezi --real-people).")


if __name__ == "__main__":
    main()

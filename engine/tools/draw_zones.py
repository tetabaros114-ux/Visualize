"""Desenează zonele și liniile unei camere peste un cadru real și le salvează în
config/zones/<camera_id>.json (schema din CLAUDE.md). Totul se face din fereastră (mouse + taste).

Rulare din rădăcina repo-ului:
    engine/.venv/bin/python engine/tools/draw_zones.py cam_crowd --at 30
    engine/.venv/bin/python engine/tools/draw_zones.py cam_queue_real --source cadru.png
        --source: un cadru (.png/.jpg) sau un clip, în loc de sursa din cameras.json
        --at:     secunda din clip (implicit start_s)
        --module: modulul scris în fișier, dacă camera nu e în cameras.json

În fereastră:
    click stânga    adaugă un colț (zonă) / un capăt (linie)
    Enter / Space   închide forma → alegi tipul cu o cifră → (linie) direcția cu w/a/s/d
    l               comută ZONĂ (poligon) ↔ LINIE (2 puncte)
    u               șterge ultimul punct       d   șterge ultima formă salvată (din modul curent)
    Esc             renunță la forma / alegerea în curs
    n / p           cadrul următor / anterior (+/- 2 s, doar pentru clipuri)
    s               salvează
    q               ieșire (dacă ai modificări nesalvate, apasă q de două ori)
Formele existente din fișier se încarcă și se desenează; params și calibration se păstrează.
"""
import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
ZONE_TYPES = ["queue", "restricted", "crowd", "area", "corridor", "front", "inside"]
LINE_TYPES = ["service_line", "entry", "boundary", "count"]
ZONE_PREFIX = {"queue": "Q", "restricted": "R", "crowd": "C", "area": "A"}
DIRECTIONS = {ord("w"): "up", ord("a"): "left", ord("s"): "down", ord("d"): "right"}
COLORS = {
    "area": (200, 200, 200), "queue": (0, 200, 255), "restricted": (0, 0, 255),
    "corridor": (255, 200, 0), "front": (0, 255, 255), "inside": (0, 255, 0),
    "crowd": (255, 0, 255),
}
MAX_W, MAX_H = 1600, 900
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".bmp"}


def camera_source(camera_id):
    cams = json.loads((ROOT / "config" / "cameras.json").read_text())["cameras"]
    for c in cams:
        if c["id"] == camera_id:
            return c["source"], float(c.get("start_s", 0)), c.get("modules") or [""]
    return None, 0.0, [""]


def read_frame(source, t_s):
    if isinstance(source, str) and Path(source).suffix.lower() in IMAGE_EXT:
        img = cv2.imread(source)
        if img is None:
            sys.exit(f"Nu pot citi imaginea {source}")
        return img
    live = isinstance(source, int) or str(source).isdigit()
    if live:
        src = int(source)
    else:
        p = Path(source)
        src = str(p if p.is_absolute() else ROOT / p)
    cap = cv2.VideoCapture(src)
    if live:
        for _ in range(15):  # camera are nevoie de câteva cadre ca să-și regleze expunerea
            cap.read()
    else:
        cap.set(cv2.CAP_PROP_POS_MSEC, t_s * 1000)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        sys.exit(f"Nu pot citi un cadru din {source} la {t_s:.1f} s")
    return frame


def next_zone_id(data, ztype):
    if ztype not in ZONE_PREFIX:  # corridor / front / inside: un singur exemplar, id = tipul
        return ztype
    used = {z["id"] for z in data["zones"]}
    i = 1
    while f"{ZONE_PREFIX[ztype]}{i}" in used:
        i += 1
    return f"{ZONE_PREFIX[ztype]}{i}"


def next_line_id(data, ltype, zone_id):
    base = f"{zone_id}_served" if (ltype == "service_line" and zone_id) else (
        f"{zone_id}_{ltype}" if zone_id else ltype)
    used = {ln["id"] for ln in data["lines"]}
    lid, i = base, 2
    while lid in used:
        lid, i = f"{base}{i}", i + 1
    return lid


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("camera_id")
    ap.add_argument("--at", type=float, default=None, help="secunda din clip (implicit start_s)")
    ap.add_argument("--source", default=None, help="imagine sau clip, în loc de sursa din cameras.json")
    ap.add_argument("--module", default=None, help="modulul (toilets, booth, safety, crowd)")
    args = ap.parse_args()

    cam_source, start_s, modules = camera_source(args.camera_id)
    source = args.source if args.source is not None else cam_source
    if source is None:
        sys.exit(f"{args.camera_id} nu e în config/cameras.json: dă sursa cu --source")
    is_clip = not (isinstance(source, str) and Path(source).suffix.lower() in IMAGE_EXT) \
        and not (isinstance(source, int) or str(source).isdigit())
    t_s = args.at if args.at is not None else start_s
    frame = read_frame(source, t_s)
    h, w = frame.shape[:2]
    scale = min(MAX_W / w, MAX_H / h, 1.0)

    path = ROOT / "config" / "zones" / f"{args.camera_id}.json"
    if path.exists():
        data = json.loads(path.read_text())
        if list(data.get("frame_size", [w, h])) != [w, h]:
            print(f"ATENȚIE: fișierul e pentru {data['frame_size']}, cadrul are {[w, h]}")
    else:
        data = {"camera_id": args.camera_id, "frame_size": [w, h], "module": args.module or modules[0],
                "zones": [], "lines": [], "params": {}}
    data["frame_size"] = [w, h]

    # step: draw → type (alegi tipul) → dir (direcția liniei)
    st = {"pts": [], "mode": "zone", "step": "draw", "type": None, "dirty": False,
          "quit_armed": False, "msg": ""}

    def on_mouse(event, x, y, *_):
        if event == cv2.EVENT_LBUTTONDOWN and st["step"] == "draw":
            st["pts"].append([round(x / scale, 1), round(y / scale, 1)])
            if st["mode"] == "line" and len(st["pts"]) > 2:
                st["pts"] = st["pts"][-2:]
            print(f"[click] {st['mode']}: punctul {st['pts'][-1]} ({len(st['pts'])} puncte)", flush=True)

    win = f"zone: {args.camera_id}"
    cv2.namedWindow(win, cv2.WINDOW_AUTOSIZE)
    cv2.setMouseCallback(win, on_mouse)

    def help_lines():
        if st["step"] == "type":
            types = ZONE_TYPES if st["mode"] == "zone" else LINE_TYPES
            return ["Alege tipul (cifra):  " + "   ".join(f"{i + 1}={t}" for i, t in enumerate(types)),
                    "Esc = renunta"]
        if st["step"] == "dir":
            return ["Directia in care se trece linia (spre casa / spre zona):",
                    "w = sus   a = stanga   s = jos   d = dreapta      Esc = renunta"]
        mode = "ZONA (poligon: click pe colturi)" if st["mode"] == "zone" else "LINIE (2 click-uri: capetele)"
        return [f"mod: {mode}   |   l = schimba zona/linie",
                "Enter = inchide forma   u = sterge punct   d = sterge ultima forma   s = salveaza   q = iesire"
                + ("   *NESALVAT*" if st["dirty"] else "")]

    def render():
        img = frame.copy()
        overlay = img.copy()
        for z in data["zones"]:
            poly = np.array(z["polygon"], dtype=np.int32)
            col = COLORS.get(z["type"], (255, 255, 255))
            cv2.fillPoly(overlay, [poly], col)
        img = cv2.addWeighted(overlay, 0.25, img, 0.75, 0)
        for z in data["zones"]:
            poly = np.array(z["polygon"], dtype=np.int32)
            col = COLORS.get(z["type"], (255, 255, 255))
            cv2.polylines(img, [poly], True, col, 2, cv2.LINE_AA)
            cv2.putText(img, f"{z['id']} ({z['type']})", tuple(poly[0]), cv2.FONT_HERSHEY_SIMPLEX,
                        0.8, col, 2, cv2.LINE_AA)
        for ln in data["lines"]:
            a, b = (tuple(map(int, p)) for p in ln["points"])
            cv2.line(img, a, b, (255, 255, 255), 3, cv2.LINE_AA)
            cv2.putText(img, f"{ln['id']} ({ln.get('in_direction', '')})", a, cv2.FONT_HERSHEY_SIMPLEX,
                        0.8, (255, 255, 255), 2, cv2.LINE_AA)
        pts = np.array(st["pts"], dtype=np.int32)
        if len(pts):
            cv2.polylines(img, [pts], st["mode"] == "zone" and len(pts) > 2, (0, 255, 0), 2, cv2.LINE_AA)
            for p in pts:
                cv2.circle(img, tuple(p), 6, (0, 255, 0), -1)
        if scale != 1.0:
            img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        lines = help_lines() + ([st["msg"]] if st["msg"] else [])
        cv2.rectangle(img, (0, 0), (img.shape[1], 26 * len(lines) + 10), (0, 0, 0), -1)
        for i, text in enumerate(lines):
            col = (0, 255, 255) if (st["step"] != "draw" or text == st["msg"]) else (255, 255, 255)
            cv2.putText(img, text, (10, 26 * (i + 1)), cv2.FONT_HERSHEY_SIMPLEX, 0.6, col, 1, cv2.LINE_AA)
        cv2.imshow(win, img)

    def reset_shape(msg=""):
        st.update(pts=[], step="draw", type=None, msg=msg)

    def add_zone(ztype):
        zid = next_zone_id(data, ztype)
        data["zones"] = [z for z in data["zones"] if z["id"] != zid] + [
            {"id": zid, "type": ztype, "polygon": st["pts"]}]
        st["dirty"] = True
        print(f"zonă adăugată: {zid} ({ztype})")
        reset_shape(f"Adaugat {zid} ({ztype}). Apasa s ca sa salvezi.")

    def add_line(ltype, direction):
        queues = [z["id"] for z in data["zones"] if z["type"] == "queue"]
        zone_id = queues[-1] if queues else (data["zones"][-1]["id"] if data["zones"] else None)
        lid = next_line_id(data, ltype, zone_id)
        ln = {"id": lid, "type": ltype, "points": st["pts"], "in_direction": direction}
        if zone_id:
            ln["zone"] = zone_id
        data["lines"].append(ln)
        st["dirty"] = True
        print(f"linie adăugată: {lid} ({ltype}, {direction}, zona {zone_id})")
        reset_shape(f"Adaugat {lid} ({ltype}, {direction}). Apasa s ca sa salvezi.")

    print(__doc__)
    while True:
        render()
        if cv2.getWindowProperty(win, cv2.WND_PROP_VISIBLE) < 1:  # fereastra închisă din butonul roșu
            if st["dirty"]:
                print("Fereastra a fost închisă fără salvare: modificările s-au pierdut.")
            break
        k = cv2.waitKey(30) & 0xFF
        if k == 255:
            continue
        print(f"[tasta] cod={k} {chr(k) if 32 < k < 127 else ''} pas={st['step']} mod={st['mode']} "
              f"puncte={len(st['pts'])}", flush=True)
        if k != ord("q"):
            st["quit_armed"] = False

        if st["step"] == "type":
            types = ZONE_TYPES if st["mode"] == "zone" else LINE_TYPES
            if k == 27:
                reset_shape("Renuntat.")
            elif ord("1") <= k < ord("1") + len(types):
                t = types[k - ord("1")]
                if st["mode"] == "zone":
                    add_zone(t)
                else:
                    st.update(type=t, step="dir")
            continue
        if st["step"] == "dir":
            if k == 27:
                reset_shape("Renuntat.")
            elif k in DIRECTIONS:
                add_line(st["type"], DIRECTIONS[k])
            continue

        if k in (13, 10, 3, 32):  # 3 = Enter de pe tastatura numerică (macOS)
            n = len(st["pts"])
            if st["mode"] == "zone" and n < 3:
                st["msg"] = "O zona are nevoie de cel putin 3 colturi."
            elif st["mode"] == "line" and n != 2:
                st["msg"] = "O linie are exact 2 capete."
            else:
                st.update(step="type", msg="")
        elif k == ord("l"):
            st["mode"] = "line" if st["mode"] == "zone" else "zone"
            reset_shape()
        elif k == ord("u") and st["pts"]:
            st["pts"].pop()
        elif k == ord("d"):
            key = "lines" if st["mode"] == "line" else "zones"
            if data[key]:
                gone = data[key].pop()["id"]
                st["dirty"] = True
                st["msg"] = f"Sters: {gone}"
        elif k in (ord("n"), ord("p")) and is_clip:
            t_s = max(0.0, t_s + (2 if k == ord("n") else -2))
            frame = read_frame(source, t_s)
        elif k == ord("s"):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
            st["dirty"] = False
            st["msg"] = f"Salvat: {path.relative_to(ROOT)}"
            print("salvat:", path.relative_to(ROOT))
        elif k == 27:
            reset_shape("Punctele formei curente au fost sterse.")
        elif k == ord("q"):
            if st["dirty"] and not st["quit_armed"]:
                st["quit_armed"] = True
                st["msg"] = "Ai modificari nesalvate: s = salveaza, q inca o data = iesi fara salvare."
            else:
                break
    cv2.destroyAllWindows()
    cv2.waitKey(1)


if __name__ == "__main__":
    main()

"""Desenează zonele și liniile unei camere peste un cadru real și le salvează în
config/zones/<camera_id>.json (schema din CLAUDE.md).

Rulare din rădăcina repo-ului:
    engine/.venv/bin/python engine/tools/draw_zones.py cam_queue_real_long
    engine/.venv/bin/python engine/tools/draw_zones.py cam_crowd --at 30     # cadrul de la secunda 30

În fereastră:
    click stânga   adaugă un colț (sau un capăt de linie)
    Enter / Space  închide forma: în terminal alegi tipul, id-ul (și area_m2 / direcția)
    l              comută între ZONĂ (poligon) și LINIE (2 puncte)
    u              șterge ultimul punct      d   șterge ultima formă salvată
    n / p          cadrul următor / anterior (+/- 2 s)
    s              salvează                  q / Esc   ieșire (întreabă dacă nu ai salvat)
Formele existente din fișier se încarcă și se desenează; se păstrează params și calibration.
"""
import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
ZONE_TYPES = ["area", "queue", "restricted", "corridor", "front", "inside", "crowd"]
LINE_TYPES = ["service_line", "entry", "boundary", "count"]
COLORS = {
    "area": (200, 200, 200), "queue": (0, 200, 255), "restricted": (0, 0, 255),
    "corridor": (255, 200, 0), "front": (0, 255, 255), "inside": (0, 255, 0),
    "crowd": (255, 0, 255),
}
MAX_W, MAX_H = 1600, 900


def load_camera(camera_id):
    cams = json.loads((ROOT / "config" / "cameras.json").read_text())["cameras"]
    for c in cams:
        if c["id"] == camera_id:
            return c
    sys.exit(f"Camera {camera_id} nu e în config/cameras.json")


def read_frame(source, t_s):
    src = int(source) if isinstance(source, int) or str(source).isdigit() else str(ROOT / source)
    cap = cv2.VideoCapture(src)
    if not isinstance(src, int):
        cap.set(cv2.CAP_PROP_POS_MSEC, t_s * 1000)
    else:
        for _ in range(15):  # camera are nevoie de câteva cadre ca să-și regleze expunerea
            cap.read()
    ok, frame = cap.read()
    cap.release()
    if not ok:
        sys.exit(f"Nu pot citi un cadru din {source} la {t_s:.1f} s")
    return frame


def ask(prompt, options=None, default=None, cast=str):
    while True:
        hint = f" [{'/'.join(options)}]" if options else ""
        hint += f" (implicit {default})" if default is not None else ""
        val = input(f"{prompt}{hint}: ").strip()
        if not val and default is not None:
            return default
        if options and val not in options:
            print("  alege una din:", ", ".join(options))
            continue
        try:
            return cast(val)
        except ValueError:
            print("  valoare greșită")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("camera_id")
    ap.add_argument("--at", type=float, default=None, help="secunda din clip (implicit start_s)")
    args = ap.parse_args()

    cam = load_camera(args.camera_id)
    t_s = args.at if args.at is not None else float(cam.get("start_s", 0))
    frame = read_frame(cam["source"], t_s)
    h, w = frame.shape[:2]
    scale = min(MAX_W / w, MAX_H / h, 1.0)

    path = ROOT / "config" / "zones" / f"{args.camera_id}.json"
    if path.exists():
        data = json.loads(path.read_text())
        if list(data.get("frame_size", [w, h])) != [w, h]:
            print(f"ATENȚIE: fișierul e pentru {data['frame_size']}, cadrul are {[w, h]}")
    else:
        data = {"camera_id": args.camera_id, "frame_size": [w, h],
                "module": (cam.get("modules") or [""])[0], "zones": [], "lines": [], "params": {}}
    data["frame_size"] = [w, h]

    state = {"pts": [], "mode": "zone", "dirty": False}

    def on_mouse(event, x, y, *_):
        if event == cv2.EVENT_LBUTTONDOWN:
            state["pts"].append([round(x / scale, 1), round(y / scale, 1)])
            if state["mode"] == "line" and len(state["pts"]) > 2:
                state["pts"] = state["pts"][-2:]

    win = f"zone: {args.camera_id}"
    cv2.namedWindow(win, cv2.WINDOW_AUTOSIZE)
    cv2.setMouseCallback(win, on_mouse)

    def render():
        img = frame.copy()
        overlay = img.copy()
        for z in data["zones"]:
            poly = np.array(z["polygon"], dtype=np.int32)
            col = COLORS.get(z["type"], (255, 255, 255))
            cv2.fillPoly(overlay, [poly], col)
            cv2.polylines(img, [poly], True, col, 2)
            cv2.putText(img, f"{z['id']} ({z['type']})", tuple(poly[0]), cv2.FONT_HERSHEY_SIMPLEX,
                        0.7, col, 2, cv2.LINE_AA)
        img = cv2.addWeighted(overlay, 0.25, img, 0.75, 0)
        for ln in data["lines"]:
            a, b = (tuple(map(int, p)) for p in ln["points"])
            cv2.line(img, a, b, (255, 255, 255), 3)
            cv2.putText(img, f"{ln['id']} ({ln.get('in_direction', '')})", a, cv2.FONT_HERSHEY_SIMPLEX,
                        0.7, (255, 255, 255), 2, cv2.LINE_AA)
        pts = np.array(state["pts"], dtype=np.int32)
        if len(pts):
            cv2.polylines(img, [pts], state["mode"] == "zone" and len(pts) > 2, (0, 255, 0), 2)
            for p in pts:
                cv2.circle(img, tuple(p), 5, (0, 255, 0), -1)
        status = (f"mod: {'ZONA' if state['mode'] == 'zone' else 'LINIE'} | t={t_s:.1f}s | "
                  f"Enter=inchide  l=zona/linie  u=undo  d=sterge ultima  n/p=cadru  s=salveaza  q=iesire"
                  + ("  *nesalvat*" if state["dirty"] else ""))
        cv2.rectangle(img, (0, 0), (w, 34), (0, 0, 0), -1)
        cv2.putText(img, status, (8, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
        if scale != 1.0:
            img = cv2.resize(img, (int(w * scale), int(h * scale)))
        cv2.imshow(win, img)

    def finish_shape():
        pts = state["pts"]
        if state["mode"] == "zone":
            if len(pts) < 3:
                print("O zonă are nevoie de cel puțin 3 colțuri.")
                return
            ztype = ask("Tip zonă", ZONE_TYPES)
            zid = ask("Id zonă", default=f"{ztype[0].upper()}{len(data['zones']) + 1}")
            z = {"id": zid, "type": ztype, "polygon": pts}
            if ztype in ("crowd", "queue", "restricted"):
                area = ask("area_m2 (suprafața reală, Enter = necunoscută)", default="")
                if area:
                    z["area_m2"] = float(area.replace(",", "."))
            data["zones"] = [x for x in data["zones"] if x["id"] != zid] + [z]
        else:
            if len(pts) != 2:
                print("O linie are exact 2 capete.")
                return
            ltype = ask("Tip linie", LINE_TYPES)
            lid = ask("Id linie", default=f"L{len(data['lines']) + 1}")
            zone_ids = [z["id"] for z in data["zones"]]
            zone = ask("Zona de care ține (Enter = niciuna)", default="")
            if zone and zone not in zone_ids:
                print(f"  atenție: zona {zone} nu există încă ({', '.join(zone_ids) or 'nicio zonă'})")
            direction = ask("Direcția de intrare", ["up", "down", "left", "right"], default="up")
            ln = {"id": lid, "type": ltype, "points": pts, "in_direction": direction}
            if zone:
                ln["zone"] = zone
            data["lines"] = [x for x in data["lines"] if x["id"] != lid] + [ln]
        state["pts"] = []
        state["dirty"] = True
        print("adăugat. Apasă s ca să salvezi.")

    print(__doc__)
    while True:
        render()
        k = cv2.waitKey(30) & 0xFF
        if k in (13, 10, 32):
            finish_shape()
        elif k == ord("l"):
            state["mode"] = "line" if state["mode"] == "zone" else "zone"
            state["pts"] = []
        elif k == ord("u") and state["pts"]:
            state["pts"].pop()
        elif k == ord("d"):
            key = "lines" if state["mode"] == "line" else "zones"
            if data[key]:
                print("șters:", data[key].pop()["id"])
                state["dirty"] = True
        elif k in (ord("n"), ord("p")) and not isinstance(cam["source"], int):
            t_s = max(0.0, t_s + (2 if k == ord("n") else -2))
            frame = read_frame(cam["source"], t_s)
        elif k == ord("s"):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
            state["dirty"] = False
            print("salvat:", path.relative_to(ROOT))
        elif k in (ord("q"), 27):
            if state["dirty"] and ask("Ieși fără să salvezi?", ["d", "n"], default="n") != "d":
                continue
            break
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()

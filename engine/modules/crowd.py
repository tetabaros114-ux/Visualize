"""Modulul `crowd`: densitatea mulțimii într-o zonă cu suprafața cunoscută.

Pentru fiecare zonă de tip `crowd` (cu `area_m2`):
  - oameni = detecțiile YOLO din cadru (toate, și cele fără ID: la mulțimi se folosește detectorul
    pe bucăți, fără tracking) al căror punct de la sol cade în zonă; cei din zonele `exclude` nu
    se numără;
  - densitate = oameni / `area_m2`, cu numărătoarea mediată pe ultimele `smooth_s` (~3 s);
  - nivel: verde sub `density_yellow` (4/m²), galben până la `density_red` (6/m²), roșu peste.
În mulțimi dese YOLO vede doar o parte din oameni (se acoperă unii pe alții), deci cifra e un
minim: evenimentul are `at_least: true`, iar pe ecran apare „cel puțin X/m²”.

Punctul de la sol: implicit jos-centru al chenarului. La camerele care filmează razant, picioarele
oamenilor din spate sunt acoperite și chenarul se termină la brâu, deci punctul ar cădea cu câțiva
metri mai departe. Cu `foot_from_head` = {"horizon_y": <px>, "height_ratio": <κ>} punctul se
calculează din creștetul capului: un om cu picioarele la y are în imagine înălțimea
κ × (y − horizon_y), deci y_picioare = max(josul chenarului, (y_cap − κ·horizon_y) / (1 − κ)).

Eveniment (type "metric", zone_id = zona crowd), cel mult o dată la `every_s`:
    { "people": 41, "people_now": 43, "area_m2": 175.0, "density": 0.23, "level": "green",
      "at_least": true, "density_yellow": 4.0, "density_red": 6.0,
      "agitation": null, "agitated": false }
Media ține peste buclele clipului (aceeași scenă); la repornirea camerei pornește de la zero.

VALUL ÎN MULȚIME (`surge_detect`, implicit oprit; 13 dec): pentru fiecare zonă `crowd`, flux optic
Farneback între două cadre procesate la rând, pe regiunea din imagine în care se văd oamenii din zonă
(micșorată la `surge_width` px, în tonuri de gri). Din el:
  - viteza = lungimea MEDIEI vectorilor (mișcarea comună a zonei, nu legănatul fiecăruia), în m/s pe sol
    (aproximativ: pixelii se duc în metri cu omografia zonei, dacă are `world_xy_m`, altfel cu
    rădăcina din pixelii zonei / `area_m2`), mediată pe `surge_smooth_s`;
  - coerența = |media vectorilor| / media |vectorilor| (1 = toți în aceeași direcție, 0 = fiecare încotro);
  - direcția față de cameră: 0° = spre dreapta, 90° = dinspre cameră (în `surge_dir_names` se pot pune
    numele locului, de ex. „față” = spre scenă).
Val = viteza ≥ `surge_speed` (prag calibrat pe partea calmă a clipului: vezi engine/tools/eval_all.py
crowd_surge) ȘI coerența ≥ `surge_coherence`, continuu `surge_hold_s` → alertă `kind: "surge"` pe zonă,
cu direcția, viteza și o captură; cât ține, `event: "update"` la `surge_resend_s`; după `surge_end_s`
sub prag, `event: "exit"` cu `ended: true`. Metrica zonei primește `motion` și `surge`.
Cu `foot_from_head` setat, regiunea de flux e mutată în sus, unde se văd corpurile oamenilor din zonă
(între `surge_body_from` și `surge_body_to` din înălțimea unui om).

AGITAȚIA (încă neimplementată, vezi `_agitation`): mișcarea medie din zonă (flux optic Farneback
pe zona micșorată la ~320 px) + cât de împrăștiate sunt direcțiile, comparate cu mediana ultimelor
~60 s; agitație = peste 3× baza și peste un minim absolut, continuu ~1,5 s. Singură → alertă
galbenă; cu densitate roșie → alertă roșie `kind: crowd` cu captură. Câmpurile `agitation` /
`agitated` sunt deja în eveniment, ca ecranele să nu se schimbe când apare.
"""
import base64
import math
from collections import deque

import cv2
import numpy as np

from .base import Module

LEVEL_BGR = {"green": (162, 213, 57), "yellow": (106, 212, 245), "red": (116, 97, 255), None: (147, 142, 142)}


class CrowdModule(Module):
    name = "crowd"
    needs_image = False  # devine True când se implementează agitația (flux optic)
    DEFAULTS = {
        "density_yellow": 4.0,   # oameni/m²: de aici „aglomerat” (galben)
        "density_red": 6.0,      # oameni/m²: de aici „foarte aglomerat” (roșu)
        "smooth_s": 3.0,         # media numărătorilor din ultimele ~3 s
        "every_s": 0.5,
        "foot_from_head": None,  # {"horizon_y": px în frame_size din fișier, "height_ratio": κ}
        # agitația: pragurile ei vin aici când se implementează
        "agitation_ratio": 3.0, "agitation_min": 1.0, "agitation_hold_s": 1.5, "agitation_base_s": 60.0,
        # valul în mulțime (flux optic); vezi docstring-ul
        "surge_detect": False,
        "surge_width": 320,          # px: lățimea la care se micșorează regiunea zonei pentru flux
        "surge_speed": 0.2,          # m/s (aprox.): viteza comună a zonei de la care e val; se calibrează pe clip
        "surge_coherence": 0.35,     # cât de „în aceeași direcție” trebuie să fie mișcarea (0–1)
        "surge_smooth_s": 0.5,       # media vitezei pe ultimele ~0,5 s
        "surge_hold_s": 0.5,         # continuu peste prag atât → alertă
        "surge_gap_s": 0.3,          # o scăpare sub prag mai scurtă de atât nu întrerupe
        "surge_end_s": 1.5,          # sub prag atât → valul s-a oprit
        "surge_resend_s": 2.0,       # cât ține valul, alerta se retrimite la atât
        "surge_body_from": 0.4, "surge_body_to": 1.0,   # ce parte din înălțimea omului intră în regiunea de flux
        "surge_dir_names": None,     # {"right", "left", "away", "toward"}: numele direcțiilor pentru locul camerei
        "snapshot_width": 1280, "snapshot_quality": 70,
    }
    DIR_NAMES = {"right": "dreapta", "left": "stânga", "away": "fundal", "toward": "cameră"}

    def __init__(self, camera_id, zones, params, emit):
        super().__init__(camera_id, zones, params, emit)
        self.needs_image = bool(self.params["surge_detect"])   # fluxul optic are nevoie de cadru

    def reset(self):
        if hasattr(self, "state"):   # buclă nouă a clipului: aceeași scenă, media merge mai departe
            for zid, st in self.state.items():   # ...dar imaginea sare, deci fluxul pornește din nou
                if st["surge"]:
                    self._surge_end(zid, st, st["over_last"])
                st.update(prev=None, prev_t=None, flow=deque(), over_since=None, over_last=-1e9, motion=None)
            return
        self.clock = 0.0
        self.state = {z.id: {"samples": deque(), "now": 0, "points": [], "last_emit": -1e9, "data": None,
                             "geom": None, "prev": None, "prev_t": None, "flow": deque(), "motion": None,
                             "over_since": None, "over_last": -1e9, "surge": None, "surges_total": 0}
                      for z in self.zones.by_type("crowd")}

    def ground_point(self, box, frame_h: float):
        """Unde stă omul, în pixeli (vezi docstring-ul modulului)."""
        x1, y1, x2, y2 = box
        fh = self.params["foot_from_head"]
        if not fh:
            return ((x1 + x2) / 2, y2)
        base_h = (self.zones.frame_size or (0, frame_h))[1] or frame_h
        hy, k = float(fh["horizon_y"]) * frame_h / base_h, float(fh["height_ratio"])
        return ((x1 + x2) / 2, max(y2, (y1 - k * hy) / (1 - k)))

    def _agitation(self, ft, zone):
        """Locul agitației (neimplementată): întoarce (valoare, agitat?). Vezi docstring-ul modulului."""
        return None, False

    def on_frame(self, ft):
        p = self.params
        self.clock += min(max(ft.dt, 0.0), 1.0)
        frame_h = ft.frame_size[1]
        for z in ft.zones.by_type("crowd"):
            st = self.state.get(z.id)
            if st is None:
                continue
            if ft.detections_fresh:
                pts = []
                for d in ft.detections:
                    if ft.zones.excluded_by(d.box):
                        continue
                    g = self.ground_point(d.box, frame_h)
                    if z.contains(g):
                        pts.append((g, d.box))
                st["now"], st["points"] = len(pts), pts
                st["samples"].append((self.clock, len(pts)))
            while st["samples"] and self.clock - st["samples"][0][0] > p["smooth_s"]:
                st["samples"].popleft()
            if not st["samples"]:
                continue
            people = sum(n for _, n in st["samples"]) / len(st["samples"])
            density = people / z.area_m2 if z.area_m2 else None
            level = None if density is None else (
                "green" if density < p["density_yellow"] else "yellow" if density < p["density_red"] else "red")
            agitation, agitated = self._agitation(ft, z)
            if p["surge_detect"] and ft.image is not None:
                self._surge(ft, z, st)
            st["data"] = {
                "people": int(round(people)),
                "people_now": st["now"],
                "area_m2": z.area_m2,
                "density": None if density is None else round(density, 2),
                "level": level,
                "at_least": True,
                "density_yellow": p["density_yellow"],
                "density_red": p["density_red"],
                "agitation": agitation,
                "agitated": agitated,
            }
            if p["surge_detect"]:
                st["data"].update(motion=self._motion_view(st["motion"]), surge=st["surge"] is not None,
                                  surge_speed=float(p["surge_speed"]), surges_total=st["surges_total"])
            if ft.t - st["last_emit"] >= p["every_s"] or ft.t < st["last_emit"]:
                st["last_emit"] = ft.t
                self.emit("metric", z.id, st["data"])

    # ------------------------------------------------------------------ valul în mulțime
    def _surge_geom(self, z, frame_size) -> dict | None:
        """Regiunea de flux a zonei (dreptunghi, mască la rezoluție mică) și matricea px/s → m/s pe sol,
        cu axele față de cameră: (spre dreapta, dinspre cameră)."""
        p = self.params
        w, h = frame_size
        poly = np.float32(z.polygon)
        fh = p["foot_from_head"]
        if fh:   # oamenii din zonă se văd deasupra punctului în care stau
            base_h = (self.zones.frame_size or (0, h))[1] or h
            hy, k = float(fh["horizon_y"]) * h / base_h, float(fh["height_ratio"])
            pts = np.vstack([np.float32([[x, y - f * k * (y - hy)] for x, y in poly])
                             for f in (float(p["surge_body_from"]), float(p["surge_body_to"]))])
        else:
            pts = poly
        hull = cv2.convexHull(pts).reshape(-1, 2)
        x0, y0 = max(0, int(hull[:, 0].min())), max(0, int(hull[:, 1].min()))
        x1, y1 = min(w, int(math.ceil(hull[:, 0].max()))), min(h, int(math.ceil(hull[:, 1].max())))
        if x1 - x0 < 16 or y1 - y0 < 16:
            return None
        scale = min(1.0, float(p["surge_width"]) / (x1 - x0))
        size = (max(8, int(round((x1 - x0) * scale))), max(8, int(round((y1 - y0) * scale))))
        mask = np.zeros((size[1], size[0]), np.uint8)
        cv2.fillConvexPoly(mask, np.int32(np.round((hull - [x0, y0]) * scale)), 255)
        # px → m: omografia zonei (dacă are world_xy_m), liniarizată în centrul ei
        A = None
        base = self.zones.frame_size or frame_size
        sx, sy = w / base[0], h / base[1]
        raw = next((r for r in (self.zones.raw or {}).get("zones", []) if r.get("id") == z.id), None)
        world = (raw or {}).get("world_xy_m")
        if world and len(world) == len(raw["polygon"]) >= 4:
            H, _ = cv2.findHomography(np.float32([[q[0] * sx, q[1] * sy] for q in raw["polygon"]]), np.float32(world))
            c = poly.mean(0)
            q = cv2.perspectiveTransform(np.float32([c, c + [1, 0], c + [0, 1]]).reshape(-1, 1, 2), H).reshape(-1, 2)
            M = np.stack([q[1] - q[0], q[2] - q[0]], axis=1)          # coloane: 1 px la dreapta / în jos, în metri
            right = M[:, 0] / (np.linalg.norm(M[:, 0]) or 1.0)
            away = np.array([-right[1], right[0]])
            if float(away @ (M @ np.array([0.0, -1.0]))) < 0:           # „în sus” în imagine = dinspre cameră
                away = -away
            A = np.stack([right, away]) @ M
        elif z.area_m2:
            a = 0.0
            for i, (ax, ay) in enumerate(z.polygon):
                bx, by = z.polygon[(i + 1) % len(z.polygon)]
                a += ax * by - bx * ay
            ppm = math.sqrt(abs(a) / 2 / z.area_m2)
            A = np.array([[1.0 / ppm, 0.0], [0.0, -1.0 / ppm]])
        if A is None:
            return None
        return {"rect": (x0, y0, x1, y1), "size": size, "scale": scale, "mask": mask > 0, "A": A,
                "frame_size": (w, h), "center": (float(hull[:, 0].mean()), float(hull[:, 1].mean()))}

    def _dir_name(self, deg: float) -> str:
        names = {**self.DIR_NAMES, **(self.params["surge_dir_names"] or {})}
        r, a, l, t = names["right"], names["away"], names["left"], names["toward"]
        return [r, f"{a}-{r}", a, f"{a}-{l}", l, f"{t}-{l}", t, f"{t}-{r}"][int(((deg % 360) + 22.5) // 45) % 8]

    def _motion_view(self, m) -> dict | None:
        if m is None:
            return None
        return {"speed": round(m["speed"], 3), "coherence": round(m["coherence"], 2),
                "direction_deg": int(round(m["deg"])) % 360, "direction": self._dir_name(m["deg"])}

    def _surge(self, ft, z, st):
        """Fluxul optic al zonei pe cadrul ăsta + regula de val (vezi docstring-ul modulului)."""
        p = self.params
        t = ft.t
        g = st["geom"]
        if g is None or g["frame_size"] != tuple(ft.frame_size):
            g = st["geom"] = self._surge_geom(z, tuple(ft.frame_size)) or {"frame_size": tuple(ft.frame_size), "rect": None}
            st["prev"] = None
        if g["rect"] is None:
            return
        x0, y0, x1, y1 = g["rect"]
        gray = cv2.resize(cv2.cvtColor(ft.image[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY), g["size"], interpolation=cv2.INTER_AREA)
        prev, prev_t = st["prev"], st["prev_t"]
        st["prev"], st["prev_t"] = gray, t
        if prev is None or not 0 < t - prev_t <= 0.5:
            st["flow"].clear()
            return
        flow = cv2.calcOpticalFlowFarneback(prev, gray, None, 0.5, 3, 15, 3, 5, 1.2, 0)
        v = flow[g["mask"]] / (g["scale"] * (t - prev_t))     # px/s, în pixelii cadrului
        vm = v @ g["A"].T                                       # m/s: (spre dreapta, dinspre cameră)
        st["flow"].append((t, float(vm[:, 0].mean()), float(vm[:, 1].mean()),
                           float(np.hypot(vm[:, 0], vm[:, 1]).mean()), float(v[:, 0].mean()), float(v[:, 1].mean())))
        while st["flow"] and t - st["flow"][0][0] > float(p["surge_smooth_s"]):
            st["flow"].popleft()
        f = np.array(st["flow"])
        mx, my, mag = float(f[:, 1].mean()), float(f[:, 2].mean()), float(f[:, 3].mean())
        speed = math.hypot(mx, my)
        m = st["motion"] = {"speed": speed, "coherence": speed / mag if mag > 1e-6 else 0.0,
                            "deg": math.degrees(math.atan2(my, mx)) % 360,
                            "px": (float(f[:, 4].mean()), float(f[:, 5].mean()))}
        over = speed >= float(p["surge_speed"]) and m["coherence"] >= float(p["surge_coherence"])
        if over:
            if st["over_since"] is None:
                st["over_since"] = t
            st["over_last"] = t
        elif st["over_since"] is not None and t - st["over_last"] > float(p["surge_gap_s"]) and st["surge"] is None:
            st["over_since"] = None
        su = st["surge"]
        if su is None:
            if st["over_since"] is not None and over and t - st["over_since"] >= float(p["surge_hold_s"]):
                st["surges_total"] += 1
                su = st["surge"] = {"since": st["over_since"], "sent": t, "peak": speed, "deg": m["deg"]}
                snap, blurred = self._snapshot(ft, z, m)
                self.emit("alert", z.id, {**self._surge_data("entry", st, t), "snapshot": snap, "blurred": blurred})
        else:
            if over:
                su["peak"], su["deg"] = max(su["peak"], speed), m["deg"]
            if t - st["over_last"] >= float(p["surge_end_s"]):
                self._surge_end(z.id, st, st["over_last"])
            elif over and t - su["sent"] >= float(p["surge_resend_s"]):   # doar cât valul încă ține
                su["sent"] = t
                self.emit("alert", z.id, self._surge_data("update", st, t))

    def _surge_data(self, event: str, st, t: float) -> dict:
        su, m, thr = st["surge"], st["motion"] or {"speed": 0.0, "coherence": 0.0}, float(self.params["surge_speed"])
        d = st["data"] or {}
        return {"kind": "surge", "event": event, "duration_s": round(max(0.0, t - su["since"]), 1),
                "speed": round(m["speed"], 3), "peak_speed": round(su["peak"], 3), "coherence": round(m["coherence"], 2),
                "direction_deg": int(round(su["deg"])) % 360, "direction": self._dir_name(su["deg"]),
                "threshold": thr, "confidence": round(min(1.0, su["peak"] / (2 * thr)), 2) if thr > 0 else None,
                "density": d.get("density"), "level": d.get("level"), "severity": "critical"}

    def _surge_end(self, zone_id: str, st, t: float):
        self.emit("alert", zone_id, {**self._surge_data("exit", st, t), "ended": True})
        st["surge"], st["over_since"] = None, None

    def _arrow(self, img, g, m, color, scale: float):
        """Săgeata mișcării comune a zonei, din centrul regiunii ei."""
        vx, vy = m["px"]
        n = math.hypot(vx, vy)
        if n < 1e-6:
            return
        thr = float(self.params["surge_speed"])
        length = (40 + 110 * min(1.0, m["speed"] / (2 * thr if thr > 0 else 1.0))) * scale
        sx, sy = img.shape[1] / g["frame_size"][0], img.shape[0] / g["frame_size"][1]
        cx, cy = g["center"][0] * sx, g["center"][1] * sy
        a = (int(cx - vx / n * length / 2), int(cy - vy / n * length / 2))
        b = (int(cx + vx / n * length / 2), int(cy + vy / n * length / 2))
        cv2.arrowedLine(img, a, b, (20, 20, 20), max(4, int(9 * scale)), cv2.LINE_AA, tipLength=0.35)
        cv2.arrowedLine(img, a, b, color, max(2, int(5 * scale)), cv2.LINE_AA, tipLength=0.35)

    def annotate(self, img) -> None:
        """În flux: săgeata valului (roșie) în zonele cu alertă."""
        if not self.params["surge_detect"]:
            return
        scale = max(img.shape[1] / 1280, 0.5)
        for st in self.state.values():
            g, m = st["geom"], st["motion"]
            if st["surge"] is not None and m is not None and g and g.get("rect"):
                self._arrow(img, g, m, LEVEL_BGR["red"], scale)

    def _snapshot(self, ft, z, m):
        """Cadrul de la începutul valului, cu zona și săgeata: (data URL, blurat?)."""
        cfg = getattr(self, "camera_cfg", None) or {}
        mode = cfg.get("blur_people")
        img = ft.image
        if mode:   # oameni reali: captura se păstrează și se servește, deci e mereu blurată
            from ..pipeline import blur_frame, blur_heads, blur_people   # import târziu: pipeline importă modulele
            boxes = [d.box for d in ft.detections]
            if mode == "heads":
                img = blur_heads(img, boxes, cfg.get("blur_light_sigma", 0.0035), cfg.get("blur_head_frac", 0.30),
                                 cfg.get("blur_sigma", 0.015))
            elif mode == "full":
                img = blur_frame(img, cfg.get("blur_sigma", 0.015))
            else:
                img = img.copy()
                blur_people(img, ft.detections)
        else:
            img = img.copy()
        scale = max(img.shape[1] / 1280, 0.5)
        cv2.polylines(img, [np.array(z.polygon, dtype=np.int32)], True, LEVEL_BGR["red"], max(1, int(2 * scale)), cv2.LINE_AA)
        g = self.state[z.id]["geom"]
        if g and g.get("rect"):
            self._arrow(img, g, m, LEVEL_BGR["red"], scale)
        w = int(self.params["snapshot_width"])
        if w and img.shape[1] > w:
            img = cv2.resize(img, (w, int(img.shape[0] * w / img.shape[1])), interpolation=cv2.INTER_AREA)
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, int(self.params["snapshot_quality"])])
        if not ok:
            return None, False
        return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode(), bool(mode)

    def overlay(self) -> dict:
        """Pentru desenul din flux: eticheta și culoarea fiecărei zone crowd + oamenii numărați în ea."""
        out = {}
        for zid, st in self.state.items():
            d = st["data"]
            if d is None:
                continue
            dens = "fara area_m2" if d["density"] is None else f"cel putin {d['density']:.2f}/m2"
            label = f"{zid}: {dens} | {d['people']} oameni vazuti"
            if d.get("surge"):
                label += " | VAL"
            out[zid] = {"label": label, "color": LEVEL_BGR["red"] if d.get("surge") else LEVEL_BGR[d["level"]],
                        "boxes": [b for _, b in st["points"]], "points": [g for g, _ in st["points"]]}
        return out

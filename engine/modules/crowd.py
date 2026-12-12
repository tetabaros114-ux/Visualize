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

AGITAȚIA (încă neimplementată, vezi `_agitation`): mișcarea medie din zonă (flux optic Farneback
pe zona micșorată la ~320 px) + cât de împrăștiate sunt direcțiile, comparate cu mediana ultimelor
~60 s; agitație = peste 3× baza și peste un minim absolut, continuu ~1,5 s. Singură → alertă
galbenă; cu densitate roșie → alertă roșie `kind: crowd` cu captură. Câmpurile `agitation` /
`agitated` sunt deja în eveniment, ca ecranele să nu se schimbe când apare.
"""
from collections import deque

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
    }

    def reset(self):
        if hasattr(self, "state"):   # buclă nouă a clipului: aceeași scenă, media merge mai departe
            return
        self.clock = 0.0
        self.state = {z.id: {"samples": deque(), "now": 0, "points": [], "last_emit": -1e9, "data": None}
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
            if ft.t - st["last_emit"] >= p["every_s"] or ft.t < st["last_emit"]:
                st["last_emit"] = ft.t
                self.emit("metric", z.id, st["data"])

    def overlay(self) -> dict:
        """Pentru desenul din flux: eticheta și culoarea fiecărei zone crowd + oamenii numărați în ea."""
        out = {}
        for zid, st in self.state.items():
            d = st["data"]
            if d is None:
                continue
            dens = "fara area_m2" if d["density"] is None else f"cel putin {d['density']:.2f}/m2"
            out[zid] = {"label": f"{zid}: {dens} | {d['people']} oameni vazuti", "color": LEVEL_BGR[d["level"]],
                        "boxes": [b for _, b in st["points"]], "points": [g for g, _ in st["points"]]}
        return out

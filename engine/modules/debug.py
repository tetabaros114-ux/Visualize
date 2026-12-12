"""Modul de verificare: câți oameni sunt în fiecare zonă și câte treceri are fiecare linie.

Evenimente (type "metric", module "debug"), cel mult o dată la `every_s` pentru fiecare zonă/linie:
    zonă:  { "people": 4, "ids": [3, 7, 9, 12], "kind": "zone", "zone_type": "queue" }
    linie: { "crossings_in": 2, "crossings_out": 0, "kind": "line", "line_type": "service_line" }
    cadru: zone_id null → { "people": 21, "tentative": 3, "people_total": 57, "stitched": 12 }
"""
from .base import Module


class DebugModule(Module):
    name = "debug"
    DEFAULTS = {"every_s": 0.5}

    def reset(self):
        self.crossings = {}  # linie → [în direcție, invers]
        self.last_emit = -1e9

    def on_frame(self, ft):
        for _per, c in ft.crossings:
            n = self.crossings.setdefault(c.line_id, [0, 0])
            n[0 if c.direction > 0 else 1] += 1
        if ft.t - self.last_emit < self.params["every_s"]:
            return
        self.last_emit = ft.t
        for z in ft.zones.zones:
            ids = sorted(p.id for p in ft.people if z.id in p.zones)
            self.emit("metric", z.id, {"people": len(ids), "ids": ids, "kind": "zone", "zone_type": z.type})
        for ln in ft.zones.lines:
            n = self.crossings.get(ln.id, [0, 0])
            self.emit("metric", ln.id, {"crossings_in": n[0], "crossings_out": n[1], "kind": "line",
                                        "line_type": ln.type})
        self.emit("metric", None, {"people": len(ft.people), "tentative": len(ft.tentative),
                                   "people_total": ft.people_total, "stitched": ft.stitched})

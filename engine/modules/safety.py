"""Modulul `safety`: deocamdată doar zona interzisă (`restricted`). Căderea (`fall`) nu e făcută.

Regula (CLAUDE.md): un om confirmat al cărui punct de jos-centru stă într-o zonă `restricted` peste
`restricted_seconds` (implicit 1 s) → alertă cu captură. „Stă” = văzut în zonă fără o pauză mai
lungă de `restricted_exit_s` (un chenar care sare un cadru sau un om pierdut o clipă nu repornește
numărătoarea și nu închide intrarea).

Evenimente (module "safety", zone_id = zona interzisă):

    alert, la intrare (o dată pe om și pe intrare):
        { "kind": "restricted", "event": "entry", "track_id": 4, "duration_s": 1.0,
          "confidence": 0.86, "threshold_s": 1.0, "people_in_zone": 1,
          "snapshot": "data:image/jpeg;base64,...", "blurred": false }
      `snapshot` = cadrul de la intrare, cu zona și chenarul omului desenate. `blurred` = cadrul e
      blurat: la camerele cu oameni reali (`blur_people` în cameras.json) captura se salvează MEREU
      blurată, oricum ar fi comutatorul „Blur”; la clipurile sintetice nu se blurează nimic.
    alert, cât timp omul rămâne în zonă, la `restricted_resend_s`:
        { "kind": "restricted", "event": "update", "track_id": 4, "duration_s": 5.2, ... }
    alert, când a ieșit (nu mai e văzut în zonă de `restricted_exit_s`):
        { "kind": "restricted", "event": "exit", "ended": true, "track_id": 4, "duration_s": 8.6 }
    metric, la `status_every_s`:
        { "people": 2, "ids": [4, 7], "intruders": 2, "entries_total": 3, "restricted_seconds": 1.0 }
      `people` = oameni în zonă acum, `intruders` = câți dintre ei au trecut de prag,
      `entries_total` = intrări numărate de la pornirea / repornirea camerei.

`engine/alerts.py` strânge alertele aceleiași zone într-una singură cât timp nu e închisă.
Evaluare: engine/.venv/bin/python -m engine.tools.eval_safety
"""
import base64

import cv2
import numpy as np

from .base import Module

RED = (60, 60, 255)  # BGR


class SafetyModule(Module):
    name = "safety"
    needs_image = True   # pentru captura de la intrare
    DEFAULTS = {
        "restricted_seconds": 1.0,     # cât stă omul în zonă până la alertă
        "restricted_exit_s": 1.0,      # nevăzut în zonă atât = a ieșit
        "restricted_resend_s": 2.0,    # cât de des se retrimite alerta cât timp omul e în zonă
        "status_every_s": 0.5,         # cât de des se trimite metrica zonei
        "snapshot_width": 1280,        # lățimea capturii (px)
        "snapshot_quality": 80,        # calitatea JPEG a capturii
    }

    def __init__(self, camera_id, zones, params, emit):
        self.entries_total = 0   # ține peste buclele clipului; repornirea camerei reface modulul
        super().__init__(camera_id, zones, params, emit)

    def reset(self):
        # (zonă, om) → {"first": când a intrat, "last": ultima dată văzut în zonă, "alerted", "sent", "conf"}
        self.inside: dict[tuple[str, int], dict] = {}
        self.last_status = -1e9

    def on_frame(self, ft):
        p = self.params
        thr, exit_s = float(p["restricted_seconds"]), float(p["restricted_exit_s"])
        zones = [z for z in ft.zones.zones if z.type == "restricted"]
        if not zones:
            return
        for z in zones:
            for per in ft.people:
                if z.id not in per.zones:
                    continue
                st = self.inside.setdefault((z.id, per.id), {"first": ft.t, "last": ft.t, "alerted": False,
                                                              "sent": -1e9, "conf": 0.0})
                st["last"], st["conf"] = ft.t, max(st["conf"], per.conf)
                stay = ft.t - st["first"]
                if not st["alerted"] and stay >= thr:
                    st["alerted"], st["sent"] = True, ft.t
                    self.entries_total += 1
                    snap, blurred = self._snapshot(ft, z, per)
                    self.emit("alert", z.id, {**self._data("entry", per.id, stay, st["conf"], z.id),
                                              "threshold_s": thr, "snapshot": snap, "blurred": blurred})
                elif st["alerted"] and ft.t - st["sent"] >= float(p["restricted_resend_s"]):
                    st["sent"] = ft.t
                    self.emit("alert", z.id, self._data("update", per.id, stay, st["conf"], z.id))
        for (zid, pid), st in list(self.inside.items()):
            if ft.t - st["last"] > exit_s:   # nu mai e în zonă
                del self.inside[(zid, pid)]
                if st["alerted"]:
                    self.emit("alert", zid, {**self._data("exit", pid, st["last"] - st["first"], st["conf"], zid),
                                             "ended": True})
        if ft.t - self.last_status >= float(p["status_every_s"]):
            self.last_status = ft.t
            for z in zones:
                ids = sorted(per.id for per in ft.people if z.id in per.zones)
                self.emit("metric", z.id, {
                    "people": len(ids), "ids": ids,
                    "intruders": sum(1 for (zid, _), st in self.inside.items() if zid == z.id and st["alerted"]),
                    "entries_total": self.entries_total, "restricted_seconds": thr})

    def _data(self, event: str, track_id: int, stay: float, conf: float, zone_id: str) -> dict:
        return {"kind": "restricted", "event": event, "track_id": track_id, "duration_s": round(stay, 1),
                "confidence": round(conf, 2),
                "people_in_zone": sum(1 for (zid, _), st in self.inside.items() if zid == zone_id and st["alerted"])}

    def _snapshot(self, ft, zone, per):
        """Cadrul de la intrare, cu zona și chenarul omului: (data URL, blurat?). (None, False) fără cadru."""
        if ft.image is None:
            return None, False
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
        cv2.polylines(img, [np.array(zone.polygon, dtype=np.int32)], True, RED, max(1, int(2 * scale)), cv2.LINE_AA)
        x1, y1, x2, y2 = map(int, per.box)
        cv2.rectangle(img, (x1, y1), (x2, y2), RED, max(2, int(3 * scale)), cv2.LINE_AA)
        cv2.circle(img, (int(per.foot[0]), int(per.foot[1])), max(3, int(4 * scale)), RED, -1, cv2.LINE_AA)
        w = int(self.params["snapshot_width"])
        if w and img.shape[1] > w:
            img = cv2.resize(img, (w, int(img.shape[0] * w / img.shape[1])), interpolation=cv2.INTER_AREA)
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, int(self.params["snapshot_quality"])])
        if not ok:
            return None, False
        return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode(), bool(mode)

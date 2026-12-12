"""Modulul `safety`: zona interzisă (`restricted`) și căderea (`fall`, pornită din params cu `fall_detect`).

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

**Căderea** (`fall_detect` true în params; implicit oprită, deci camerele fără ea nu rulează pose):
la fiecare cadru procesat rulează YOLO26-pose pe cadrul întreg. Un om e „la orizontală” dacă trunchiul
(mijlocul umerilor → mijlocul șoldurilor) face cel mult `fall_torso_deg` (30°) cu orizontala imaginii
ȘI chenarul e de cel puțin `fall_box_ratio` (1,3) ori mai lat decât înalt (cine stă jos sprijinit pe
spate are chenarul lat, dar trunchiul la 50–60°; cine se apleacă peste cineva are trunchiul orizontal,
dar chenarul îngust). Oamenii la orizontală se urmăresc după loc (suprapunerea chenarelor).
„După o coborâre bruscă”: când apare la orizontală, în ultimele `fall_drop_s` (2 s) trebuie să fi fost
în același loc un chenar mai înalt, față de care cel de acum are cel mult `fall_drop_ratio` (0,7) din
înălțime; cine e deja întins când pornește camera nu dă alertă. Alertă când stă la orizontală
`fall_seconds` (3 s). **Asistat:** dacă alt om (care nu e el însuși la orizontală) stă la mai puțin de
`assist_dist_m` (1 m, pe sol, din omografia zonelor cu `world_xy_m`; fără ea, din înălțimea chenarului)
de omul căzut, continuu `assist_seconds` (2 s), alerta are `assisted: true` și gravitatea „atenție” în
loc de „critic”. E „verificare de către om”, nu diagnostic.

    alert: { "kind": "fall", "event": "entry | update | exit", "track_id": 2, "duration_s": 3.0,
             "threshold_s": 3.0, "confidence": 0.66, "torso_deg": 8, "assisted": false,
             "severity": "critical | warning", "snapshot": ..., "blurred": false, "ended": true la exit }
      `duration_s` = de cât timp e la orizontală; `zone_id` = zona în care e (sau null).
    metric (zone_id null), la `status_every_s`:
           { "kind": "fall", "down_now": 2, "alerted_now": 2, "assisted_now": 1, "falls_total": 3 }
Evaluare: engine/.venv/bin/python -m engine.tools.eval_all fall_yes_plaza fall_no_plaza
"""
import base64
import math
from types import SimpleNamespace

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
        # --- căderea (vezi docstring-ul); pornită doar pe camerele unde a trecut evaluarea
        "fall_detect": False,
        "fall_seconds": 3.0,           # cât stă la orizontală până la alertă
        "fall_torso_deg": 30.0,        # trunchiul la cel mult atâtea grade de orizontală
        "fall_box_ratio": 1.3,         # chenarul de cel puțin atâtea ori mai lat decât înalt
        "fall_kp_conf": 0.5,           # încrederea minimă a umerilor și șoldurilor din pose
        "fall_drop_ratio": 0.7,        # coborâre bruscă: înălțimea chenarului a scăzut la cel mult atât...
        "fall_drop_s": 2.0,            # ...față de cel mai înalt chenar din același loc, în ultimele secunde
        "fall_feet_near": 0.35,        # picioarele omului în picioare la cel mult atât × înălțimea lui de chenarul întins
        "fall_gap_s": 2.0,             # nevăzut la orizontală atât = s-a ridicat
        "fall_same_place": 0.6,        # același om = mijlocul trunchiului la cel mult atât × lungimea trunchiului
        "fall_resend_s": 2.0,          # cât de des se retrimite alerta cât timp e jos
        "assist_dist_m": 1.0,          # „asistat”: alt om la mai puțin de atât...
        "assist_seconds": 2.0,         # ...continuu, atâtea secunde
        "fall_pose_model": "yolo26n-pose.pt", "fall_pose_imgsz": 960, "fall_pose_conf": 0.15,
    }

    def __init__(self, camera_id, zones, params, emit):
        self.entries_total = 0   # ține peste buclele clipului; repornirea camerei reface modulul
        self.falls_total = 0
        self._pose = None        # YOLO26-pose, încărcat la primul cadru doar dacă `fall_detect` e pornit
        self._H = None           # omografia sol: pixeli → metri (pentru „asistat”)
        self._H_built = False
        super().__init__(camera_id, zones, params, emit)

    def reset(self):
        # (zonă, om) → {"first": când a intrat, "last": ultima dată văzut în zonă, "alerted", "sent", "conf"}
        self.inside: dict[tuple[str, int], dict] = {}
        self.last_status = -1e9
        # căderi: oamenii la orizontală, urmăriți după loc
        self.down: dict[int, dict] = {}
        self._down_seq = 0
        self._pose_hist: list[tuple[float, list]] = []   # (t, chenarele tuturor oamenilor) din ultimele secunde
        self._last_fall_status = -1e9

    def on_frame(self, ft):
        if self.params["fall_detect"] and ft.image is not None:
            self._falls(ft)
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

    # ------------------------------------------------------------------ căderea
    @staticmethod
    def _iou(a, b) -> float:
        iw, ih = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
        if iw <= 0 or ih <= 0:
            return 0.0
        inter = iw * ih
        return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter)

    def _ground(self, frame_size):
        """Omografia sol (pixeli → metri) din prima zonă cu `world_xy_m`; fără ea, distanțele se
        estimează din înălțimea chenarului."""
        self._H_built = True
        raw = self.zones.raw or {}
        base = self.zones.frame_size or frame_size
        sx, sy = frame_size[0] / base[0], frame_size[1] / base[1]
        for z in raw.get("zones", []):
            w = z.get("world_xy_m")
            if w and len(w) == len(z["polygon"]) >= 4:
                px = np.float32([[q[0] * sx, q[1] * sy] for q in z["polygon"]])
                self._H, _ = cv2.findHomography(px, np.float32(w))
                return

    def _dist_m(self, helper_box, body_box) -> float:
        """Distanța pe sol (m) de la picioarele celuilalt om la corpul întins (segmentul de-a lungul lui)."""
        hx, hy = (helper_box[0] + helper_box[2]) / 2, helper_box[3]
        by = body_box[1] + 0.75 * (body_box[3] - body_box[1])
        pts = np.float32([[hx, hy], [body_box[0], by], [body_box[2], by]])
        if self._H is not None:
            pts = cv2.perspectiveTransform(pts.reshape(-1, 1, 2), self._H).reshape(-1, 2)
            scale = 1.0
        else:   # un om în picioare are ~1,7 m: pixelii pe metru din înălțimea chenarului celuilalt
            scale = 1.7 / max(1.0, helper_box[3] - helper_box[1])
        q, a, b = pts
        ab = b - a
        u = float(np.clip(np.dot(q - a, ab) / (float(np.dot(ab, ab)) or 1.0), 0.0, 1.0))
        return float(np.linalg.norm(q - (a + u * ab))) * scale

    def _tallest_before(self, box, t: float) -> float:
        """Cel mai înalt chenar care a fost în același loc în ultimele `fall_drop_s` (0 = niciunul).
        „Același loc” = se suprapune cu chenarul omului întins (cel puțin 20% din cel mai mic dintre ele)
        SAU picioarele lui erau la cel mult `fall_feet_near` × înălțimea lui de chenarul întins: cine
        cade spre cameră ajunge cu tot corpul sub locul în care stătea, fără nicio suprapunere."""
        p = self.params
        h = box[3] - box[1]
        tallest = 0.0
        for t0, boxes in self._pose_hist:
            if not 0 < t - t0 <= float(p["fall_drop_s"]):
                continue
            for b in boxes:
                bh = b[3] - b[1]
                iw = min(box[2], b[2]) - max(box[0], b[0])
                ih = min(box[3], b[3]) - max(box[1], b[1])
                same = iw > 0 and ih > 0 and iw * ih >= 0.2 * min((b[2] - b[0]) * bh, (box[2] - box[0]) * h)
                if not same:
                    fx = (b[0] + b[2]) / 2
                    dx, dy = max(box[0] - fx, 0.0, fx - box[2]), max(box[1] - b[3], 0.0, b[3] - box[3])
                    same = math.hypot(dx, dy) <= float(p["fall_feet_near"]) * bh
                if same:
                    tallest = max(tallest, bh)
        return tallest

    def _falls(self, ft):
        p = self.params
        if self._pose is None:
            from ..detector import PoseEstimator   # import târziu: doar camerele cu `fall_detect` încarcă modelul
            self._pose = PoseEstimator(p["fall_pose_model"], int(p["fall_pose_imgsz"]), float(p["fall_pose_conf"]))
        if not self._H_built:
            self._ground(ft.frame_size)
        t = ft.t
        dets = self._pose(ft.image)
        lying, upright = [], []
        for box, conf, kp in dets:
            sh, hp = kp[[5, 6]], kp[[11, 12]]
            kc = float(min(sh[:, 2].min(), hp[:, 2].min()))
            sm, hm = sh[:, :2].mean(0), hp[:, :2].mean(0)
            ang = math.degrees(math.atan2(abs(float(hm[1] - sm[1])), abs(float(hm[0] - sm[0])) + 1e-6))
            w, h = box[2] - box[0], box[3] - box[1]
            if kc >= p["fall_kp_conf"] and ang <= p["fall_torso_deg"] and w >= p["fall_box_ratio"] * h:
                mid = (float(sm[0] + hm[0]) / 2, float(sm[1] + hm[1]) / 2)
                lying.append((box, conf, ang, mid, float(np.hypot(*(hm - sm)))))
            else:
                upright.append(box)
        # oamenii la orizontală: același loc = același om. „Locul” e întâi mijlocul trunchiului (la un om
        # întins abia se mișcă): când cineva cade chiar lângă un om deja căzut, chenarele lor se amestecă o
        # secundă, dar trunchiurile rămân la zeci de pixeli. Perechile se fac de la cea mai mică distanță.
        # Ce rămâne nepotrivit se mai încearcă pe suprapunerea chenarelor (≥ 0,5), dar doar între chenare
        # de înălțimi apropiate: omul care tocmai aterizează alunecă puțin, iar cel care încă e în cădere
        # (chenar mult mai înalt) nu e omul deja întins de lângă el.
        owner: dict[int, int] = {}
        taken = set()
        pairs = sorted((float(np.hypot(mid[0] - c["mid"][0], mid[1] - c["mid"][1])), i, cid)
                       for i, (_b, _c, _a, mid, _l) in enumerate(lying) for cid, c in self.down.items())
        for d, i, cid in pairs:
            if d <= float(p["fall_same_place"]) * max(lying[i][4], self.down[cid]["len"]) \
                    and i not in owner and cid not in taken:
                owner[i] = cid
                taken.add(cid)
        pairs = sorted(((self._iou(box, c["box"]), i, cid) for i, (box, _c, _a, _m, _l) in enumerate(lying)
                        for cid, c in self.down.items() if i not in owner and cid not in taken), reverse=True)
        for v, i, cid in pairs:
            hb, hc = lying[i][0][3] - lying[i][0][1], self.down[cid]["box"][3] - self.down[cid]["box"][1]
            if v >= 0.5 and max(hb, hc) <= 1.35 * min(hb, hc) and i not in owner and cid not in taken:
                owner[i] = cid
                taken.add(cid)
        for i, (box, conf, ang, mid, length) in enumerate(lying):
            if i in owner:
                c = self.down[owner[i]]
            else:
                self._down_seq += 1
                c = self.down[self._down_seq] = {
                    "id": self._down_seq, "first": t, "tall": self._tallest_before(box, t), "dropped": False,
                    "alerted": False, "sent": -1e9, "conf": 0.0, "near_since": None, "near_last": -1e9,
                    "assisted": False}
            c.update(box=box, last=t, conf=max(c["conf"], conf), ang=ang, mid=mid, len=length)
            # coborâre bruscă: chenarul de acum e mult mai scund decât cel mai înalt chenar care era în
            # același loc înainte să apară la orizontală (se verifică și după aceea: în primul cadru omul
            # poate fi încă în cădere, cu chenarul înalt)
            if not c["dropped"] and c["tall"] > 0 and box[3] - box[1] <= float(p["fall_drop_ratio"]) * c["tall"]:
                c["dropped"] = True
        self._pose_hist.append((t, [d[0] for d in dets]))
        self._pose_hist = [e for e in self._pose_hist if 0 <= t - e[0] <= float(p["fall_drop_s"]) + 0.5]

        for cid, c in list(self.down.items()):
            if t - c["last"] > float(p["fall_gap_s"]):   # s-a ridicat (sau nu mai e văzut)
                del self.down[cid]
                if c["alerted"]:
                    self.emit("alert", c.get("zone"), {**self._fall_data("exit", c, c["last"] - c["first"]), "ended": True})
                continue
            # asistat: alt om, care nu e la orizontală, lângă el, continuu `assist_seconds`. Se judecă doar în
            # cadrele în care omul e văzut la orizontală (când se ridică, propriul chenar nu e „altcineva”),
            # iar un chenar care se suprapune mult cu al lui e tot el.
            if c["last"] == t:
                near = any(self._iou(b, c["box"]) < 0.3 and self._dist_m(b, c["box"]) < float(p["assist_dist_m"])
                           for b in upright)
                if near:
                    c["near_since"] = t if c["near_since"] is None else c["near_since"]
                    c["near_last"] = t
                elif t - c["near_last"] > 0.5:   # o clipă nevăzut lângă el nu întrerupe
                    c["near_since"] = None
            assisted = c["assisted"] if c["last"] != t else (
                c["near_since"] is not None and t - c["near_since"] >= float(p["assist_seconds"]))
            stay = c["last"] - c["first"]   # cât a fost VĂZUT jos (nu și secundele de după ce s-a ridicat)
            if not c["alerted"]:
                if c["dropped"] and stay >= float(p["fall_seconds"]):
                    c["alerted"], c["sent"], c["assisted"] = True, t, assisted
                    self.falls_total += 1
                    foot = ((c["box"][0] + c["box"][2]) / 2, c["box"][3])
                    zone = next((z for z in ft.zones.zones if z.type != "exclude" and z.contains(foot)), None)
                    c["zone"] = zone.id if zone else None
                    snap, blurred = self._snapshot(ft, zone, SimpleNamespace(box=c["box"], foot=foot))
                    self.emit("alert", c["zone"], {**self._fall_data("entry", c, stay),
                                                    "threshold_s": float(p["fall_seconds"]),
                                                    "snapshot": snap, "blurred": blurred})
            elif assisted != c["assisted"] or t - c["sent"] >= float(p["fall_resend_s"]):
                c["sent"], c["assisted"] = t, assisted
                self.emit("alert", c.get("zone"), self._fall_data("update", c, stay))
        if t - self._last_fall_status >= float(p["status_every_s"]):
            self._last_fall_status = t
            alerted = [c for c in self.down.values() if c["alerted"]]
            self.emit("metric", None, {"kind": "fall", "down_now": len(self.down), "alerted_now": len(alerted),
                                       "assisted_now": sum(1 for c in alerted if c["assisted"]),
                                       "falls_total": self.falls_total, "fall_seconds": float(p["fall_seconds"])})

    @staticmethod
    def _fall_data(event: str, c: dict, stay: float) -> dict:
        return {"kind": "fall", "event": event, "track_id": c["id"], "duration_s": round(stay, 1),
                "confidence": round(c["conf"], 2), "torso_deg": int(round(c.get("ang", 0))),
                "assisted": bool(c["assisted"]), "severity": "warning" if c["assisted"] else "critical"}

    def annotate(self, img) -> None:
        """În flux: chenar roșu (galben dacă e asistat) pe omul căzut, cu de cât timp e jos."""
        scale = max(img.shape[1] / 1280, 0.5)
        for c in self.down.values():
            if not c["alerted"]:
                continue
            col = (106, 212, 245) if c["assisted"] else (116, 97, 255)   # Warm Yellow / Coral Red (BGR)
            x1, y1, x2, y2 = map(int, c["box"])
            cv2.rectangle(img, (x1, y1), (x2, y2), col, max(2, int(3 * scale)), cv2.LINE_AA)
            text = f"CAZUT {c['last'] - c['first']:.0f} s" + (" | asistat" if c["assisted"] else "")
            (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.6 * scale, max(1, int(2 * scale)))
            cv2.rectangle(img, (x1, y1 - th - int(10 * scale)), (x1 + tw + int(8 * scale), y1), col, -1)
            cv2.putText(img, text, (x1 + int(4 * scale), y1 - int(5 * scale)), cv2.FONT_HERSHEY_SIMPLEX,
                        0.6 * scale, (20, 20, 20), max(1, int(2 * scale)), cv2.LINE_AA)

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
        if zone is not None:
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

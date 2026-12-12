"""Modulul `booth`: funnel-ul unui stand (trecători → opriri → intrări) și timpul mediu petrecut.

Pe oameni unici (track-urile lipite de motor; cei sub 1 s nu ajung aici):
  - **trecător** = a fost în zona `corridor`;
  - **oprire** = a stat în `front` peste `stop_seconds` (4 s) continuu, cu viteză mică
    (< `stop_speed_mps` dacă podeaua are coordonate în metri, altfel < `stop_speed_px_s`);
    se adună timpul cu viteză mică; o mișcare scurtă (< 2 × `slow_grace_s`) sau o ieșire scurtă din
    zonă (< `slow_grace_s`, chenar care sare) nu o întrerupe;
  - **intrare** = a stat în `inside` peste `enter_seconds` (2 s) continuu; cine intră fără să fi
    fost numărat la oprire se numără și la opriri (funnel: intrări ≤ opriri ≤ trecători);
    `stopped_front_only` = doar opririle din `front`;
  - **timp mediu** = media timpului petrecut în `front` + `inside`, pentru cei care s-au oprit
    sau au intrat.

Emite (type "metric", module "booth", zone_id = zona `front`), o dată la `every_s`:
    { "passersby": 312, "stopped": 58, "entered": 21, "stop_rate": 0.19, "enter_rate": 0.36,
      "avg_dwell_s": 74, "in_front": 3, "inside": 2,
      "interval_s": 900, "interval_start": 1765540800,
      "interval": { "passersby": 40, "stopped": 9, "entered": 3 },
      "history": [ { "start": ..., "passersby": ..., "stopped": ..., "entered": ... }, ... ],
      "history_1m": [ ... la fel, pe minut ... ], "since": <ora de la care se adună totalurile> }
`stop_rate` = opriri / trecători; `enter_rate` = intrări / opriri. Intervalele sunt de 15 minute
(ceas real). Totalurile NU se resetează la bucla clipului (clipul joacă rolul unei camere care
filmează continuu); doar starea fiecărui om se resetează.
"""
from collections import OrderedDict

import cv2
import numpy as np

from .base import Module


class BoothModule(Module):
    name = "booth"
    DEFAULTS = {
        "stop_seconds": 4.0,
        "enter_seconds": 2.0,
        "stop_speed_mps": 0.5,
        "stop_speed_px_s": 30.0,   # la 1920 px lățime, dacă podeaua n-are coordonate în metri
        "slow_grace_s": 1.0,
        "speed_window_s": 1.0,
        "interval_s": 900,
        "history_intervals": 8,
        "minute_history": 30,        # și pe minut (ultimele 30), pentru graficul din demo
        "every_s": 1.0,
    }

    def __init__(self, *a, **k):
        self.totals = {"passersby": 0, "stopped": 0, "entered": 0, "direct_entries": 0}
        self.dwells: list[float] = []
        self.intervals: OrderedDict = OrderedDict()
        self.minutes: OrderedDict = OrderedDict()
        self.since: float | None = None
        self.H = None
        self._H_built = False
        super().__init__(*a, **k)

    def reset(self):
        """Buclă nouă: starea fiecărui om de la zero; totalurile și intervalele rămân."""
        self.people: dict[int, dict] = {}
        self.last_emit = -1e9

    # ---------------------------------------------------------------- geometrie
    def _ground(self, frame_size):
        """Omografia podea: pixeli → metri, din prima zonă cu world_xy_m (4+ colțuri)."""
        self._H_built = True
        raw = self.zones.raw or {}
        base = self.zones.frame_size or frame_size
        sx, sy = frame_size[0] / base[0], frame_size[1] / base[1]
        for z in raw.get("zones", []):
            w = z.get("world_xy_m")
            if w and len(w) == len(z["polygon"]) >= 4:
                px = np.float32([[p[0] * sx, p[1] * sy] for p in z["polygon"]])
                self.H, _ = cv2.findHomography(px, np.float32(w))
                return

    def _speed(self, per, px_scale) -> tuple[float, bool]:
        """Viteza pe ultima `speed_window_s`: (valoare, în_metri)."""
        h = per.history
        if len(h) < 2:
            return 0.0, self.H is not None
        t1, x1, y1 = h[-1]
        old = next((e for e in h if t1 - e[0] <= self.params["speed_window_s"]), h[0])
        dt = t1 - old[0]
        if dt <= 0:
            return 0.0, self.H is not None
        if self.H is not None:
            a, b = cv2.perspectiveTransform(np.float32([[old[1], old[2]], [x1, y1]]).reshape(-1, 1, 2),
                                            self.H).reshape(-1, 2)
            return float(np.linalg.norm(b - a)) / dt, True
        return float(np.hypot(x1 - old[1], y1 - old[2])) / px_scale / dt, False

    # ---------------------------------------------------------------- cadru
    @staticmethod
    def _bucket_in(store: OrderedDict, wall: float, size: float, keep: int):
        start = int(wall // size * size)
        if start not in store:
            store[start] = {"start": start, "passersby": 0, "stopped": 0, "entered": 0}
            while len(store) > keep:
                store.popitem(last=False)
        return store[start]

    def _bucket(self, wall: float):
        return self._bucket_in(self.intervals, wall, self.params["interval_s"], self.params["history_intervals"])

    def _minute(self, wall: float):
        return self._bucket_in(self.minutes, wall, 60, self.params["minute_history"])

    def _count(self, key: str, wall: float):
        self.totals[key] += 1
        self._bucket(wall)[key] += 1
        self._minute(wall)[key] += 1

    def on_frame(self, ft):
        p = self.params
        if self.since is None:
            self.since = ft.wall
        if not self._H_built:
            self._ground(ft.frame_size)
        px_scale = ft.frame_size[0] / 1920.0
        types = {z.id: z.type for z in ft.zones.zones}
        front_id = next((z.id for z in ft.zones.zones if z.type == "front"), None)

        in_front = in_inside = 0
        for per in ft.people:
            st = self.people.get(per.id)
            if st is None:
                st = self.people[per.id] = {"last_t": ft.t, "passer": False, "stopped": False, "entered": False,
                                            "slow_front": 0.0, "fast_for": 0.0, "inside_for": 0.0, "dwell": 0.0}
            dt = min(max(0.0, ft.t - st["last_t"]), 0.5)
            st["last_t"] = ft.t
            ztypes = {types.get(z) for z in per.zones}

            if "corridor" in ztypes and not st["passer"]:
                st["passer"] = True
                self._count("passersby", ft.wall)

            speed, metric = self._speed(per, px_scale)
            slow = speed < (p["stop_speed_mps"] if metric else p["stop_speed_px_s"])
            if "front" in ztypes:
                in_front += 1
                st["out_front"] = 0.0
                if slow:
                    st["slow_front"] += dt  # timp cumulat cu viteză mică cât stă în front
                    st["fast_for"] = 0.0
                else:
                    st["fast_for"] += dt
                    if st["fast_for"] > p["slow_grace_s"] * 2:  # a plecat mai departe: de la zero
                        st["slow_front"] = 0.0
                if st["slow_front"] >= p["stop_seconds"] and not st["stopped"]:
                    st["stopped"] = True
                    self._count("stopped", ft.wall)
            else:
                st["out_front"] = st.get("out_front", 0.0) + dt
                if st["out_front"] > p["slow_grace_s"]:  # ieșiri scurte (chenar care sare) nu resetează
                    st["slow_front"], st["fast_for"] = 0.0, 0.0

            if "inside" in ztypes:
                in_inside += 1
                st["inside_for"] += dt
                if st["inside_for"] >= p["enter_seconds"] and not st["entered"]:
                    st["entered"] = True
                    self._count("entered", ft.wall)
                    if not st["stopped"]:  # funnel: cine intră s-a și oprit (a trecut direct)
                        st["stopped"] = True
                        self._count("stopped", ft.wall)
                        self.totals["direct_entries"] += 1
            else:
                st["inside_for"] = 0.0

            if ztypes & {"front", "inside"}:
                st["dwell"] += dt

        for per in ft.ended:
            st = self.people.pop(per.id, None)
            if st and (st["stopped"] or st["entered"]):
                self.dwells.append(st["dwell"])

        if ft.t - self.last_emit >= p["every_s"] or ft.t < self.last_emit:
            self.last_emit = ft.t
            ongoing = [st["dwell"] for st in self.people.values() if st["stopped"] or st["entered"]]
            all_dwells = self.dwells + ongoing
            tot = self.totals
            cur = self._bucket(ft.wall)
            self._minute(ft.wall)  # minutele fără evenimente apar cu 0
            self.emit("metric", front_id, {
                "passersby": tot["passersby"], "stopped": tot["stopped"], "entered": tot["entered"],
                "stop_rate": round(tot["stopped"] / tot["passersby"], 2) if tot["passersby"] else None,
                "enter_rate": round(tot["entered"] / tot["stopped"], 2) if tot["stopped"] else None,
                "avg_dwell_s": round(float(np.mean(all_dwells)), 1) if all_dwells else None,
                "stopped_front_only": tot["stopped"] - tot["direct_entries"],
                "in_front": in_front, "inside": in_inside,
                "interval_s": p["interval_s"], "interval_start": cur["start"],
                "interval": {k: cur[k] for k in ("passersby", "stopped", "entered")},
                "history": list(self.intervals.values()),
                "history_1m": list(self.minutes.values()),
                "since": round(self.since, 1),
            })

"""Istoricul pe zone, pe minut, pentru graficele platformei organizatorului (design/flo_v3).

Aditiv: doar ascultă evenimentele de pe bus (metricile modulelor `crowd` și `toilets`) și le adună
pe minute. Nu schimbă nimic din detecție, tracking, zone sau praguri. Stă doar în memorie: la
repornirea engine-ului o ia de la zero.

Pentru fiecare (cameră, zonă) și fiecare minut:
  crowd    density (media pe minut, oameni/m²), density_max, people (media), level (cel mai rău
           nivel din minutul acela: green < yellow < red)
  toilets  people (media oamenilor la coadă), people_max, est_wait_min (media timpului estimat),
           served_per_min (media ritmului netezit al modulului), departures (plecări numărate în
           minutul acela = cu cât a crescut `served_total`); null unde coada nu numără plecări
"""
import threading
import time

STEP_S = 60                 # un punct pe minut
KEEP_MINUTES = 24 * 60      # cât ținem în memorie (ca să existe și „Azi”)
DEFAULT_MINUTES = 60        # cât întoarce /history dacă nu se cere altfel
MODULES = ("crowd", "toilets")
LEVEL_RANK = {"green": 0, "yellow": 1, "red": 2}


def _is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _acc(bucket: dict, key: str, value):
    if not _is_num(value):
        return
    bucket[key + "_sum"] = bucket.get(key + "_sum", 0.0) + value
    bucket[key + "_n"] = bucket.get(key + "_n", 0) + 1
    bucket[key + "_max"] = max(bucket.get(key + "_max", value), value)


def _mean(bucket: dict, key: str, digits: int):
    n = bucket.get(key + "_n", 0)
    return round(bucket[key + "_sum"] / n, digits) if n else None


def _max(bucket: dict, key: str, digits: int):
    v = bucket.get(key + "_max")
    return round(v, digits) if isinstance(v, float) else v


def _point(module: str, t: int, b: dict | None) -> dict:
    b = b or {}
    if module == "crowd":
        return {"t": t, "n": b.get("n", 0), "density": _mean(b, "density", 3),
                "density_max": _max(b, "density", 3), "people": _mean(b, "people", 1), "level": b.get("level")}
    return {"t": t, "n": b.get("n", 0), "people": _mean(b, "people", 1), "people_max": _max(b, "people", 1),
            "est_wait_min": _mean(b, "est_wait_min", 1), "served_per_min": _mean(b, "served_per_min", 2),
            "departures": b.get("departures")}


class History:
    def __init__(self, keep_minutes: int = KEEP_MINUTES):
        self.keep = keep_minutes
        self._lock = threading.Lock()
        self._zones: dict[tuple, dict] = {}   # (cameră, zonă) → {"module", "buckets": {minut: sume}, "served_last"}

    def add(self, ev: dict):
        """Un eveniment de pe bus. Se poate apela din orice fir."""
        if ev.get("type") != "metric" or ev.get("module") not in MODULES:
            return
        d = ev.get("data") or {}
        minute = int(ev["ts"] // STEP_S) * STEP_S
        with self._lock:
            z = self._zones.setdefault((ev["camera_id"], ev.get("zone_id")),
                                       {"module": ev["module"], "buckets": {}, "served_last": None})
            b = z["buckets"].get(minute)
            if b is None:
                b = z["buckets"][minute] = {"n": 0}
                extra = len(z["buckets"]) - self.keep
                if extra > 0:
                    for old in sorted(z["buckets"])[:extra]:
                        del z["buckets"][old]
            b["n"] += 1
            if ev["module"] == "crowd":
                _acc(b, "density", d.get("density"))
                _acc(b, "people", d.get("people"))
                level = d.get("level")
                if level in LEVEL_RANK and LEVEL_RANK[level] >= LEVEL_RANK.get(b.get("level"), -1):
                    b["level"] = level
            else:
                _acc(b, "people", d.get("people"))
                _acc(b, "est_wait_min", d.get("est_wait_min"))
                _acc(b, "served_per_min", d.get("served_per_min"))
                total = d.get("served_total")
                if _is_num(total):
                    last = z["served_last"]
                    # totalul scade doar când camera a fost repornită: atunci a pornit din nou de la zero
                    gained = 0 if last is None else (total - last if total >= last else total)
                    b["departures"] = b.get("departures", 0) + gained
                    z["served_last"] = total

    def seed(self, payload: dict) -> int:
        """Pune la loc minutele dintr-un răspuns `GET /history` salvat înainte de repornirea engine-ului
        (variabila VIS_HISTORY_SEED), ca graficele să nu pornească de la zero. Întoarce câte minute a pus."""
        count = 0
        with self._lock:
            for cam, zones in (payload.get("cameras") or {}).items():
                for zone, z in (zones or {}).items():
                    module = z.get("module")
                    if module not in MODULES:
                        continue
                    dst = self._zones.setdefault((cam, zone), {"module": module, "buckets": {}, "served_last": None})
                    keys = ((("density", "density_max"), ("people", None)) if module == "crowd" else
                            (("people", "people_max"), ("est_wait_min", None), ("served_per_min", None)))
                    for p in z.get("points") or []:
                        n, t = p.get("n") or 0, p.get("t")
                        if not n or not _is_num(t) or int(t) in dst["buckets"]:
                            continue
                        b = {"n": n}
                        for key, top in keys:
                            v = p.get(key)
                            if _is_num(v):
                                b[key + "_sum"], b[key + "_n"] = v * n, n
                                b[key + "_max"] = p[top] if top and _is_num(p.get(top)) else v
                        if module == "crowd" and p.get("level") in LEVEL_RANK:
                            b["level"] = p["level"]
                        if module != "crowd" and _is_num(p.get("departures")):
                            b["departures"] = p["departures"]
                        dst["buckets"][int(t)] = b
                        count += 1
        return count

    def get(self, camera_id: str | None = None, minutes: int = DEFAULT_MINUTES, now: float | None = None) -> dict:
        """Ultimele `minutes` minute (cu tot cu minutul curent, încă neterminat), un punct pe minut,
        de la cel mai vechi la cel mai nou. Minutele fără date au `n` = 0 și valorile null."""
        now = time.time() if now is None else now
        minutes = max(1, min(int(minutes), self.keep))
        current = int(now // STEP_S) * STEP_S
        ticks = [current - STEP_S * i for i in range(minutes - 1, -1, -1)]
        cameras: dict[str, dict] = {}
        with self._lock:
            for (cam, zone), z in self._zones.items():
                if camera_id is not None and cam != camera_id:
                    continue
                cameras.setdefault(cam, {})[zone or ""] = {
                    "module": z["module"], "points": [_point(z["module"], t, z["buckets"].get(t)) for t in ticks]}
        return {"now": round(now, 2), "current": current, "minutes": minutes, "step_s": STEP_S, "cameras": cameras}

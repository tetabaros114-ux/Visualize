"""Modulul `toilets`: oameni la coadă, plecări peste linia de servire, timp estimat.

Pentru fiecare zonă `queue` cu linia ei `service_line` (linia cu `"zone": <id>`, sau singura linie
de servire), emite (type "metric", module "toilets", zone_id = zona):

    { "people": 14,                 # cifra afișată
      "at_least": false,            # true = „cel puțin X” (coadă grămadă, YOLO subnumără)
      "people_yolo": 8,             # oameni confirmați cu picioarele în zonă, văzuți în cadrul ăsta
      "people_memory": 11,          # cu memoria scurtă (`people_memory_s`); null dacă e oprită
      "people_by_length": 14,       # estimarea după lungimea cozii (doar queue_shape "line")
      "served_total": 3,            # plecări de la începutul buclei
      "served_per_min": 1.9,        # ritmul folosit (implicit din params, apoi cel măsurat)
      "rate_source": "default | blend | measured",
      "est_wait_min": 7.4 }         # oameni / ritm, netezit

**Plecare**, pentru `queue_shape` "cluster" (coadă grămadă, Laziz): un om confirmat iese din zona
queue și nu revine în ea `depart_hold_s` (5 s); a stat înainte în zonă ≥ `min_in_queue_s`; omul
pierdut de tracker în zonă nu e o ieșire; cel pierdut după ieșire se numără, dacă nu apare un om
nou lângă el (`count_lost_after_exit`); linia de servire e opțională și se ignoră.
`count_departures` false = modulul numără doar oamenii („cel puțin X”), fără plecări și fără timp.

**Plecare** pentru "line" (o singură dată pe om):
  - trecere netă peste `service_line` în direcția ei: omul ajunge de partea de plecare (la > 12 px
    de linie) și rămâne acolo `depart_confirm_s` (2 s) sau dispare acolo; dacă revine, nu se
    numără. Contează dacă înainte a fost de partea de așteptare SAU a apărut prima dată la
    < `disappear_px` de linie (în coada compactă, omul din față e văzut abia când e pe linie);
    cine apare direct departe, de partea cealaltă (iese din cabină, trece prin spate), nu contează;
  - sau (`count_disappear`) un om confirmat care dispare la < `disappear_px` de linie și se mișca
    spre ea (cabina / ușa îl ascunde înainte să treacă de tot).

**Oameni la coadă**, după `queue_shape`:
  - "line": maximul dintre YOLO și estimarea după lungime: picioarele oamenilor din zonă proiectate
    pe axa cozii (de la linia de servire spre capăt), cel mai îndepărtat / `spacing_m` (în metri,
    dacă zona are `world_xy_m`), altfel proporțional cu `queue_capacity` (oameni în zona plină);
  - "cluster": doar YOLO, afișat „cel puțin X” (oamenii stau grămadă și se acoperă).
`people_memory_s` > 0 (memorie scurtă, pentru orice formă): un om văzut în zonă în ultimele N
secunde se numără în continuare, chiar dacă YOLO l-a pierdut în cadrul curent (acoperit de alții);
iese din memorie imediat ce e văzut în afara zonei sau într-o zonă `exclude`.

**Dubluri:** două plecări la < `dedup_s` (1,5 s) și < `dedup_px` (80 px) pe linie = una singură
(același om cu track-ul rupt).

**Renunțare** (`count_abandon`, implicit oprit; doar pentru "line"): un om confirmat care a stat în
zona cozii cel puțin `abandon_min_s` (5 s, cumulat) și apoi e văzut afară, dincolo de capătul de
intrare al cozii (de partea de afară a liniei `entry` a zonei, la > 12 px de ea; fără linie de
intrare: dincolo de capătul axei cozii), fără să fi fost numărat la plecări. Se numără dacă nu
revine în zonă `abandon_confirm_s` (2 s) sau dacă tracker-ul îl pierde acolo, afară. Evenimentul
de stare primește `abandoned_total`, `abandon_rate` (renunțări / (renunțări + plecări)) și
`last_abandon`; în plus, la fiecare renunțare pleacă un eveniment separat:
    { "type": "metric", "module": "queue_events", "zone_id": <zona>,
      "data": { "kind": "abandon", "track_id": 7, "t": 17.2, "waited_s": 14.1,
                "abandoned_total": 1, "abandon_rate": 0.33 } }
(alt `module`, ca paginile care citesc starea cozii să nu-l confunde cu ea).

**Totaluri:** plecările și ritmul rămân peste bucla clipului; la repornirea camerei
(`POST /cameras/{id}/restart`) modulul pornește de la zero.

**Ritm:** plecări pe minut, cu ritmul implicit `default_served_per_min` ca „prior” de
`prior_minutes` minute: la început e cel implicit, apoi trece treptat la cel măsurat.
"""
from collections import deque

import cv2
import numpy as np

from .base import Module


def _touch(a, b, margin: float = 0.0) -> bool:
    """Chenarele a și b se ating / se suprapun."""
    return a[0] - margin <= b[2] and b[0] - margin <= a[2] and a[1] - margin <= b[3] and b[1] - margin <= a[3]


class _Queue:
    """Starea unei cozi (o zonă queue + linia ei de servire)."""

    def __init__(self, zone, line, raw_zone: dict | None, raw_line: dict | None):
        self.zone_id, self.line_id = zone.id, line.id if line else None
        self.raw_zone, self.raw_line = raw_zone or {}, raw_line or {}
        # totaluri: rămân peste bucla clipului (se resetează doar la repornirea camerei)
        self.departures: deque = deque()  # momentele plecărilor, pe ceasul modulului (self.clock)
        self.served_total = 0
        self.abandoned_total = 0
        self.last_abandon: dict | None = None
        self.entry_id: str | None = None   # linia de intrare a cozii (pentru renunțări), dacă există
        self.duplicates = 0
        self.wait_ema: float | None = None
        self.clock_start: float | None = None
        self.axis = None  # (H: px→axă, origine, versor, lungime, în_metri)
        self.new_loop()

    def new_loop(self):
        """Starea pe oameni (ID-urile tracker-ului încep de la zero la fiecare buclă)."""
        self.pending: dict[int, tuple] = {}  # om → (când a ajuns de partea de plecare, picior)
        self.first_d: dict[int, float] = {}  # om → distanța față de linie la prima apariție (+ = plecare)
        self.min_d: dict[int, float] = {}    # om → cât de mult a fost de partea de așteptare
        self.served_ids: set[int] = set()
        self.recent: list[tuple[float, tuple]] = []  # plecări numărate: (t, picior)
        # queue_shape "cluster": ieșiri din zonă care așteaptă confirmarea (nu revine depart_hold_s)
        self.out_pending: dict[int, tuple] = {}   # om → (t ieșire, picior la ieșire)
        self.lost_pending: dict[int, tuple] = {}  # om ieșit și apoi pierdut → (t ieșire, ultimul picior, t pierdut)
        self.in_time: dict[int, float] = {}       # om → cât a stat în zonă (cumulat)
        # renunțări: timpul stat la coadă și ieșirile pe la intrare care așteaptă confirmarea
        self.queued_s: dict[int, float] = {}      # om → cât a stat în zona cozii (cumulat)
        self.ab_pending: dict[int, float] = {}    # om → de când e afară, dincolo de intrare
        self.abandoned_ids: set[int] = set()
        self.people_ema: float | None = None
        self.seen_in: dict[int, float] = {}       # om → ultima dată văzut în zonă (people_memory_s)
        self.last_emit = -1e9
        self.first_t: float | None = None


class ToiletsModule(Module):
    name = "toilets"
    DEFAULTS = {
        "queue_shape": "line",
        "spacing_m": 0.5,            # măsurat pe clipul de test toilets_queue_many (~0,5 m în coada deasă)
        "packed_gap": None,          # None = 1,5 × spacing (în m, sau în px dacă zona n-are world_xy_m)
        "queue_capacity": None,
        "default_served_per_min": 2.0,
        "prior_minutes": 2.0,
        "rate_window_s": 300.0,
        "depart_confirm_s": 2.0,
        "count_disappear": None,     # None = da pentru "line", nu pentru "cluster"
        "disappear_px": 60.0,        # la 1920 px lățime
        "people_smooth_s": 2.0,
        "people_memory_s": 0.0,      # > 0: omul văzut în zonă în ultimele N s se numără și dacă YOLO l-a pierdut acum
        "wait_smooth_s": 5.0,
        "count_departures": True,    # False = doar oamenii la coadă („cel puțin X”), fără plecări și fără timp estimat
        "count_lost_after_exit": True,   # cluster: False = omul pierdut de tracker înainte de termen nu se numără
        "depart_hold_s": 5.0,        # cluster: plecare = iese din zonă și nu revine 5 s
        "min_in_queue_s": 2.0,       # cluster: a stat în zonă cel puțin atât (nu un trecător pe margine)
        "return_px": 80.0,           # cluster: un om nou apărut în zonă la < 80 px de unul ieșit și pierdut = a revenit
        "dedup_s": 1.5,              # două plecări la < 1,5 s și < 80 px pe linie = una singură
        "dedup_px": 80.0,            # la 1920 px lățime
        "count_abandon": False,      # renunțări la coadă (doar "line"); pornit din params pe camerele unde a trecut evaluarea
        "abandon_min_s": 5.0,        # a stat la coadă cel puțin atât înainte să plece
        "abandon_confirm_s": 2.0,    # afară, dincolo de intrare, fără să revină
        "every_s": 0.5,
    }

    def reset(self):
        """Buclă nouă a clipului: doar starea pe oameni. Totalurile și ritmul rămân (repornirea
        camerei construiește modulul din nou, deci pornește de la zero)."""
        if getattr(self, "queues", None):
            for q in self.queues.values():
                q.new_loop()
            return
        self.clock = 0.0  # timp scurs, continuu peste bucle (suma dt)
        self.queues: dict[str, _Queue] = {}
        raw = self.zones.raw or {}
        raw_z = {z["id"]: z for z in raw.get("zones", [])}
        raw_l = {ln["id"]: ln for ln in raw.get("lines", [])}
        service = self.zones.lines_of_type("service_line")
        for z in self.zones.by_type("queue"):
            line = next((ln for ln in service if ln.zone == z.id), None)
            if line is None and len(service) == 1:
                line = service[0]
            q = _Queue(z, line, raw_z.get(z.id), raw_l.get(line.id) if line else None)
            entry = [ln for ln in self.zones.lines_of_type("entry") if ln.zone == z.id]
            q.entry_id = entry[0].id if entry else None
            self.queues[z.id] = q
        self._axis_frame = None

    # ---------------------------------------------------------------- geometrie
    def _build_axis(self, q: _Queue, zone, line, frame_size):
        """Axa cozii: din mijlocul liniei de servire spre centrul zonei. În metri dacă avem world_xy_m."""
        world_z = q.raw_zone.get("world_xy_m")
        poly_px = np.float32(zone.polygon)
        if world_z and len(world_z) == len(poly_px) >= 4:
            H, _ = cv2.findHomography(poly_px, np.float32(world_z))
            pts = np.float32(world_z)
            if q.raw_line.get("world_xy_m"):
                origin = np.float32(q.raw_line["world_xy_m"]).mean(0)
            else:
                origin = self._to_axis_space(H, np.float32([line.a, line.b])).mean(0)
            metric = True
        else:
            H = None
            pts = poly_px
            origin = np.float32([line.a, line.b]).mean(0)
            metric = False
        u = pts.mean(0) - origin
        u = u / (np.linalg.norm(u) or 1.0)
        length = float(max((pts - origin) @ u))
        q.axis = (H, origin, u, length, metric)
        self._axis_frame = frame_size

    @staticmethod
    def _to_axis_space(H, pts):
        if H is None:
            return np.float32(pts)
        return cv2.perspectiveTransform(np.float32(pts).reshape(-1, 1, 2), H).reshape(-1, 2)

    def _by_length(self, q: _Queue, people) -> int | None:
        """Estimarea după lungime. Oamenii detectați se proiectează pe axa cozii (de la linia de
        servire spre capăt). Dacă vecinii sunt aproape unul de altul (golul median ≤ `packed_gap`,
        implicit 1,5 × spacing), coada e compactă: cei nevăzuți sunt ascunși, deci
        n = cel mai îndepărtat / spacing (golurile și porțiunea de lângă linie se umplu). Altfel
        coada e rară și golurile sunt reale: n = câți se văd."""
        if q.axis is None:
            return None
        if not people:
            return 0
        H, origin, u, length, metric = q.axis
        if metric:
            spacing = float(self.params["spacing_m"])
        else:
            cap = self.params.get("queue_capacity")
            if not cap:
                return None
            spacing = (length or 1.0) / float(cap)
        packed_gap = float(self.params.get("packed_gap") or 1.5 * spacing)
        feet = np.float32([p.foot for p in people]).reshape(-1, 2)
        s = np.sort((self._to_axis_space(H, feet) - origin) @ u)
        if len(s) < 2 or float(np.median(np.diff(s))) > packed_gap:
            return len(s)
        n = 1 + int(max(0.0, float(s[0])) / spacing)          # de la linie la primul om văzut
        n += int(sum(max(1, round(g / spacing)) for g in np.diff(s)))  # golurile dintre vecini
        if not metric:
            n = min(n, int(self.params["queue_capacity"]))
        return n

    # ---------------------------------------------------------------- cadru
    def on_frame(self, ft):
        if not self.queues:
            return
        p = self.params
        shape = p["queue_shape"]
        count_disappear = p["count_disappear"] if p["count_disappear"] is not None else shape == "line"
        px_scale = ft.frame_size[0] / 1920.0
        lines = {ln.id: ln for ln in ft.zones.lines}
        zones = {z.id: z for z in ft.zones.zones}
        self.clock += min(max(ft.dt, 0.0), 1.0)

        for q in self.queues.values():
            if q.first_t is None or ft.t < q.first_t:
                q.first_t = ft.t
            if q.clock_start is None:
                q.clock_start = self.clock
            line = lines.get(q.line_id)
            zone = zones[q.zone_id]
            if line is not None and (q.axis is None or self._axis_frame != ft.frame_size):
                self._build_axis(q, zone, line, ft.frame_size)

            # --- plecări (vezi docstring)
            if not p["count_departures"]:
                pass
            elif shape == "cluster":  # ieșire din zonă fără revenire; linia de servire se ignoră
                self._cluster_departures(q, ft, px_scale)
            elif line is not None:  # "line": după partea liniei pe care stă fiecare om
                self._departures(q, line, ft, px_scale, count_disappear)

            # --- renunțări (au stat la coadă și au ieșit pe la intrare, neserviți)
            abandon_on = bool(p["count_abandon"]) and shape == "line" and bool(p["count_departures"])
            if abandon_on:
                self._abandons(q, lines.get(q.entry_id), ft, px_scale)

            # --- oameni la coadă
            in_zone = [per for per in ft.people if q.zone_id in per.zones]
            n_yolo = len(in_zone)
            n_mem = self._with_memory(q, in_zone, ft) if p["people_memory_s"] else None
            n_len = None
            if shape == "line" and line is not None:
                n_len = self._by_length(q, in_zone)
            shown = max(n_yolo, n_mem or 0, n_len or 0)
            a = 1.0 - np.exp(-ft.dt / p["people_smooth_s"]) if q.people_ema is not None else 1.0
            q.people_ema = shown if q.people_ema is None else q.people_ema + a * (shown - q.people_ema)

            # --- ritm și timp estimat
            while q.departures and self.clock - q.departures[0] > p["rate_window_s"]:
                q.departures.popleft()
            observed_min = max(0.0, min(self.clock - q.clock_start, p["rate_window_s"])) / 60.0
            prior_min = float(p["prior_minutes"])
            default = float(p["default_served_per_min"])
            rate = (len(q.departures) + prior_min * default) / (observed_min + prior_min)
            source = "default" if not q.departures else ("measured" if observed_min >= 2 * prior_min else "blend")
            wait = q.people_ema / rate if rate > 0 else None
            if wait is not None:
                b = 1.0 - np.exp(-ft.dt / p["wait_smooth_s"]) if q.wait_ema is not None else 1.0
                q.wait_ema = wait if q.wait_ema is None else q.wait_ema + b * (wait - q.wait_ema)

            if ft.t - q.last_emit >= p["every_s"] or ft.t < q.last_emit:
                q.last_emit = ft.t
                counting = bool(p["count_departures"])
                self.emit("metric", q.zone_id, {
                    "people": int(round(q.people_ema)),
                    "at_least": shape == "cluster",
                    "people_yolo": n_yolo,
                    "people_memory": n_mem,
                    "people_by_length": n_len,
                    "served_total": q.served_total if counting else None,
                    "duplicates_merged": q.duplicates,
                    "served_per_min": round(rate, 2) if counting else None,
                    "rate_source": source if counting else "off",
                    "est_wait_min": round(q.wait_ema, 1) if counting and q.wait_ema is not None else None,
                    "abandoned_total": q.abandoned_total if abandon_on else None,
                    "abandon_rate": self._abandon_rate(q) if abandon_on else None,
                    "last_abandon": q.last_abandon if abandon_on else None,
                })

    @staticmethod
    def _abandon_rate(q: _Queue) -> float | None:
        left = q.abandoned_total + q.served_total
        return round(q.abandoned_total / left, 2) if left else None

    def _outside_entrance(self, q: _Queue, entry, foot, band: float) -> bool:
        """Piciorul e afară, dincolo de capătul de intrare al cozii?"""
        if entry is not None:   # de partea de afară a liniei de intrare, în dreptul ei
            return entry.signed_dist(foot) * entry.in_side() < -band and -0.5 <= entry.along(foot) <= 1.5
        if q.axis is None:
            return False
        H, origin, u, length, _metric = q.axis   # fără linie de intrare: dincolo de capătul axei cozii
        s = float((self._to_axis_space(H, np.float32([foot]))[0] - origin) @ u)
        return s > length

    def _abandons(self, q: _Queue, entry, ft, px_scale: float):
        p = self.params
        band = 12.0 * px_scale
        for per in ft.people:
            if q.zone_id in per.zones:
                q.queued_s[per.id] = q.queued_s.get(per.id, 0.0) + min(max(ft.dt, 0.0), 0.5)
                q.ab_pending.pop(per.id, None)   # s-a întors la coadă
                continue
            if per.id in q.served_ids or per.id in q.pending or per.id in q.abandoned_ids:
                continue
            if q.queued_s.get(per.id, 0.0) < p["abandon_min_s"]:
                continue
            if self._outside_entrance(q, entry, per.foot, band):
                q.ab_pending.setdefault(per.id, ft.t)
        for pid, t0 in list(q.ab_pending.items()):
            if ft.t - t0 >= p["abandon_confirm_s"]:
                self._abandon(q, pid, t0)
        for per in ft.ended:
            if per.id in q.ab_pending:   # pierdut de tracker după ce ieșise pe la intrare
                self._abandon(q, per.id, q.ab_pending[per.id])
            q.queued_s.pop(per.id, None)

    def _abandon(self, q: _Queue, pid: int, t: float):
        q.ab_pending.pop(pid, None)
        if pid in q.served_ids or pid in q.abandoned_ids:
            return
        q.abandoned_ids.add(pid)
        q.abandoned_total += 1
        q.last_abandon = {"track_id": pid, "t": round(t, 2), "waited_s": round(q.queued_s.get(pid, 0.0), 1)}
        self._emit("metric", "queue_events", q.zone_id, {
            "kind": "abandon", **q.last_abandon, "abandoned_total": q.abandoned_total,
            "abandon_rate": self._abandon_rate(q)})

    def _with_memory(self, q: _Queue, in_zone: list, ft) -> int:
        """Oamenii din zonă, cu memorie scurtă: cine a fost văzut în zonă în ultimele
        `people_memory_s` secunde rămâne numărat, chiar dacă YOLO l-a pierdut în cadrul ăsta.
        Iese din memorie imediat ce e văzut în afara zonei (sau într-o zonă `exclude`)."""
        keep = float(self.params["people_memory_s"])
        here = {per.id for per in in_zone}
        visible = {per.id for per in ft.people} | {per.id for per in ft.tentative} | {per.id for per in ft.ignored}
        for pid in [k for k, seen in q.seen_in.items()
                    if (k in visible and k not in here) or not 0 <= ft.t - seen <= keep]:
            del q.seen_in[pid]
        for pid in here:
            q.seen_in[pid] = ft.t
        return len(q.seen_in)

    def _departures(self, q: _Queue, line, ft, px_scale: float, count_disappear: bool):
        p = self.params
        band = 12.0 * px_scale
        near = p["disappear_px"] * px_scale
        side = line.in_side()
        for per in ft.people:
            if per.id in q.served_ids:
                continue
            d = line.signed_dist(per.foot) * side  # > 0 = partea de plecare
            if per.id not in q.first_d:  # unde l-am văzut prima dată (din istoricul lui)
                h = per.history[0] if per.history else (per.first_t, *per.foot)
                q.first_d[per.id] = line.signed_dist((h[1], h[2])) * side
            q.min_d[per.id] = min(q.min_d.get(per.id, d), d)
            if d > band and -0.1 <= line.along(per.foot) <= 1.1:
                # „a apărut lângă linie” nu se aplică celor care erau deja în cadru la pornirea buclei
                appeared = per.first_t - q.first_t > 1.0 and q.first_d[per.id] <= near
                eligible = q.min_d[per.id] < -band or appeared
                if eligible and per.id not in q.pending:
                    q.pending[per.id] = (ft.t, per.foot)
            elif d < -band:
                q.pending.pop(per.id, None)  # a revenit de partea de așteptare: nu se numără
        for pid, (t0, foot) in list(q.pending.items()):
            if ft.t - t0 >= p["depart_confirm_s"]:
                self._depart(q, pid, t0, foot, ft, px_scale, line)
        for per in ft.ended:
            if per.id not in q.served_ids:
                if per.id in q.pending:  # a dispărut de partea cealaltă
                    t0, foot = q.pending[per.id]
                    self._depart(q, per.id, t0, foot, ft, px_scale, line)
                elif count_disappear and self._vanished_at_line(per, line, px_scale):
                    self._depart(q, per.id, per.last_t, per.foot, ft, px_scale, line)
            for dct in (q.pending, q.first_d, q.min_d):
                dct.pop(per.id, None)

    def _cluster_departures(self, q: _Queue, ft, px_scale: float):
        """queue_shape "cluster": plecare = un om confirmat iese din zona queue (piciorul văzut în
        afara ei, nu pierdut de tracker în mulțime) și nu revine `depart_hold_s`. Ieșirile scurte și
        du-te-vino pe margine se anulează la revenire. Dacă omul ieșit e pierdut înainte de termen,
        se așteaptă în continuare: un om nou apărut în zonă la < `return_px` de el = a revenit."""
        p = self.params
        hold = float(p["depart_hold_s"])
        ended = {per.id for per in ft.ended}
        for per, z, stay in ft.exited:
            if z != q.zone_id or per.id in q.served_ids:
                continue
            q.in_time[per.id] = q.in_time.get(per.id, 0.0) + stay
            if per.id in ended:  # pierdut în zonă (ascuns în mulțime): nu e o ieșire
                continue
            if q.in_time[per.id] >= p["min_in_queue_s"]:
                q.out_pending[per.id] = (ft.t, per.foot)
        for per, z in ft.entered:
            if z != q.zone_id:
                continue
            if per.id in q.out_pending:  # a revenit: du-te-vino pe margine
                q.out_pending.pop(per.id)
            elif per.first_t >= ft.t - 1.5 or per.age < 1.5:
                # om nou în zonă: poate e unul ieșit și pierdut care s-a întors (alt ID)
                near = [(pid, v) for pid, v in q.lost_pending.items()
                        if np.hypot(per.foot[0] - v[1][0], per.foot[1] - v[1][1]) < p["return_px"] * px_scale]
                if near:
                    q.lost_pending.pop(min(near, key=lambda x: ft.t - x[1][2])[0])
        for per in ft.ended:
            if per.id in q.out_pending:
                t0, _ = q.out_pending.pop(per.id)
                # pierdut înainte de termen: rămâne în așteptare (un om nou apărut lângă el = a revenit).
                # În mulțimea deasă e des un track rupt, nu o plecare (cam_queue_real 620–825 s: 24 de
                # plecări numărate față de 6 reale; cu False: 10): de aceea se poate opri din params.
                if p["count_lost_after_exit"]:
                    q.lost_pending[per.id] = (t0, per.foot, ft.t)
            q.in_time.pop(per.id, None)
        for store in (q.out_pending, q.lost_pending):
            for pid, v in list(store.items()):
                if ft.t - v[0] >= hold:
                    store.pop(pid)
                    self._depart(q, pid, v[0], v[1], ft, px_scale)

    def _depart(self, q: _Queue, pid: int, t: float, foot, ft, px_scale: float, line=None):
        """Plecarea omului `pid` la momentul t (timpul clipului), cu piciorul în `foot`. Dacă o
        plecare numărată e la < dedup_s și < dedup_px de ea (de-a lungul liniei de servire, dacă
        regula e cu linie; altfel în cadru), e același om (track rupt): nu se mai numără."""
        q.pending.pop(pid, None)
        q.served_ids.add(pid)
        p = self.params

        def dist(f0, f1):
            if line is not None:
                ln = float(np.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]))
                return abs(line.along(f0) - line.along(f1)) * ln
            return float(np.hypot(f0[0] - f1[0], f0[1] - f1[1]))

        if any(abs(t - t1) < p["dedup_s"] and dist(foot, f1) < p["dedup_px"] * px_scale for t1, f1 in q.recent):
            q.duplicates += 1
            return
        q.recent = [r for r in q.recent if ft.t - r[0] < 10.0] + [(t, tuple(foot))]
        q.served_total += 1
        q.departures.append(self.clock - max(0.0, ft.t - t))

    def _vanished_at_line(self, per, line, px_scale) -> bool:
        if not per.history:
            return False
        d = line.signed_dist(per.foot)
        if abs(d) > self.params["disappear_px"] * px_scale or not -0.1 <= line.along(per.foot) <= 1.1:
            return False
        # se mișca spre partea de plecare (ultima secundă)
        t_end = per.history[-1][0]
        old = next((h for h in per.history if t_end - h[0] <= 1.0), per.history[0])
        move = line.signed_dist(per.foot) - line.signed_dist((old[1], old[2]))
        return move * line.in_side() >= 0

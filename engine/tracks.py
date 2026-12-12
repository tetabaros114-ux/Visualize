"""Peste ID-urile ByteTrack: lipirea track-urilor rupte, ignorarea celor scurte, zone și treceri.

- **Lipire:** un ID ByteTrack nou, apărut la < `stitch_max_gap_s` (1,5 s) după ce un om s-a
  pierdut și la < `stitch_max_px` (40 px, la 1920 px lățime) de ultima lui poziție, e același om:
  primește ID-ul vechi.
- **Track-uri scurte:** un om e `confirmed` după `min_track_s` (1 s) de la prima apariție.
  Modulele lucrează doar cu oameni confirmați; trecerile de linie făcute în prima secundă nu se
  pierd: se raportează în cadrul în care omul devine confirmat.
- **Poziția** unui om = punctul de jos-centru al chenarului (picioarele).
- **Treceri de linie, cu bandă de toleranță:** fiecare om are o parte „stabilă” față de fiecare
  linie, schimbată doar când picioarele ajung la > `line_band_px` (12 px, la 1920 px lățime) de
  linie, și doar dacă noua parte ține `line_confirm_s` (0,4 s): un chenar care sare o clipă (doi
  oameni suprapuși) nu produce treceri dus-întors. O trecere = schimbarea confirmată a părții, cu
  proiecția pe linie între capetele ei; momentul raportat e primul cadru de partea cealaltă.
"""
from collections import deque
from dataclasses import dataclass, field

from .detector import Track
from .geometry import Point, ZoneSet

DEFAULTS = {"min_track_s": 1.0, "stitch_max_gap_s": 1.5, "stitch_max_px": 40.0, "lost_after_s": 1.5,
            "line_band_px": 12.0, "line_confirm_s": 0.4}


@dataclass
class Crossing:
    line_id: str
    direction: int      # +1 = în direcția liniei (in_direction), -1 = invers
    t: float            # momentul trecerii (secunde în clip)


@dataclass
class Person:
    id: int
    first_t: float
    last_t: float
    box: tuple[float, float, float, float]
    foot: Point
    conf: float = 0.0
    confirmed: bool = False
    zones: set[str] = field(default_factory=set)
    zone_enter_t: dict[str, float] = field(default_factory=dict)  # zona → când a intrat
    history: deque = field(default_factory=lambda: deque(maxlen=50))  # (t, x, y)
    pending: list[Crossing] = field(default_factory=list)  # treceri făcute înainte de confirmare
    line_side: dict[str, int] = field(default_factory=dict)  # linie → partea stabilă (-1 / +1)
    line_cand: dict[str, tuple[int, float]] = field(default_factory=dict)  # linie → (partea nouă, din când)
    raw_ids: list[int] = field(default_factory=list)
    hidden: str | None = None  # zona `exclude` în care e acum (modulele nu-l văd), altfel None

    @property
    def age(self) -> float:
        return self.last_t - self.first_t


@dataclass
class FrameTracks:
    """Ce primește fiecare modul la fiecare cadru procesat."""
    t: float                         # secunde în clip (pentru fișiere) / time.time() (live)
    wall: float                      # time.time() la citirea cadrului
    dt: float                        # timp de la cadrul procesat anterior
    people: list[Person]             # oamenii confirmați, văzuți în cadrul ăsta
    tentative: list[Person]          # văzuți acum, dar încă sub min_track_s
    crossings: list[tuple[Person, Crossing]]   # treceri raportate în cadrul ăsta (doar confirmați)
    entered: list[tuple[Person, str]]          # (om, zonă) intrări în cadrul ăsta (confirmați)
    exited: list[tuple[Person, str, float]]    # (om, zonă, cât a stat) ieșiri din zonă
    ended: list[Person]              # oameni pierduți definitiv (> lost_after_s nevăzuți)
    zones: ZoneSet
    frame_size: tuple[int, int]
    image: object = None             # cadrul (numpy), pentru module care au nevoie (pose, flux optic)
    gen: int = 0                     # bucla clipului (crește la buclă / repornire)
    people_total: int = 0            # oameni confirmați de la începutul buclei
    stitched: int = 0                # câte track-uri rupte au fost lipite
    ignored: list[Person] = field(default_factory=list)  # văzuți acum în zone `exclude` (nu apar în people)
    detections: list[Track] = field(default_factory=list)  # toate detecțiile cadrului, și cele fără ID (crowd)
    detections_fresh: bool = True    # False = detectorul n-a rulat pe cadrul ăsta (`detect_every`), sunt cele vechi


class TrackManager:
    def __init__(self, zones: ZoneSet, params: dict | None = None):
        p = {**DEFAULTS, **(params or {})}
        self.min_track_s = float(p["min_track_s"])
        self.gap_s = float(p["stitch_max_gap_s"])
        self.max_px = float(p["stitch_max_px"])
        self.lost_after_s = float(p["lost_after_s"])
        self.band_px = float(p["line_band_px"])
        self.confirm_s = float(p["line_confirm_s"])
        self.base_zones = zones
        self.reset()

    def reset(self):
        self.people: dict[int, Person] = {}      # id om → Person (activi sau pierduți recent)
        self.raw_to_person: dict[int, int] = {}  # id ByteTrack → id om
        self.next_id = 1
        self.last_t: float | None = None
        self.stitched = 0
        self.total_people = 0

    def update(self, tracks: list[Track], t: float, wall: float, frame_size: tuple[int, int],
               image=None, gen: int = 0) -> FrameTracks:
        zones = self.base_zones.scaled_to(*frame_size)
        px_scale = frame_size[0] / 1920.0
        dt = 0.0 if self.last_t is None else max(0.0, t - self.last_t)
        self.last_t = t

        # 1) ID-urile ByteTrack deja cunoscute își păstrează omul
        seen: dict[int, Track] = {}
        new: list[Track] = []
        for tr in tracks:
            if tr.track_id is None:
                continue
            pid = self.raw_to_person.get(tr.track_id)
            if pid is None or pid in seen:
                new.append(tr)
            else:
                seen[pid] = tr
        # 2) ID-urile noi: lipite de un om pierdut recent (care nu e în cadrul ăsta), sau om nou
        for tr in new:
            pid = self._stitch(tr, t, px_scale, exclude=set(seen))
            self.raw_to_person[tr.track_id] = pid
            seen[pid] = tr

        crossings, entered, exited, out_people, tentative, ignored = [], [], [], [], [], []
        has_exclude = any(z.type == "exclude" for z in zones.zones)
        for pid, tr in seen.items():
            per = self.people[pid]
            if tr.track_id not in per.raw_ids:
                per.raw_ids.append(tr.track_id)
            per.box, per.foot, per.conf, per.last_t = tr.box, tr.foot, tr.conf, t
            per.history.append((t, *tr.foot))

            # zonă `exclude`: omul rămâne urmărit (îl recunoaștem când iese), dar modulele nu-l văd.
            # Zonele în care era se închid ca ieșiri reale (a plecat din ele, nu l-am pierdut).
            per.hidden = zones.excluded_by(tr.box) if has_exclude else None
            if per.hidden:
                for z in per.zones:
                    stay = t - per.zone_enter_t.pop(z, t)
                    if per.confirmed:
                        exited.append((per, z, stay))
                per.zones = set()
                per.line_cand.clear()
                ignored.append(per)
                continue

            # treceri de linie, cu bandă de toleranță (vezi docstring-ul modulului)
            band = self.band_px * px_scale
            for ln in zones.lines:
                d = ln.signed_dist(per.foot)
                if abs(d) <= band:
                    continue
                side = 1 if d > 0 else -1
                stable = per.line_side.get(ln.id)
                if stable is None or side == stable:
                    per.line_side[ln.id] = side
                    per.line_cand.pop(ln.id, None)
                    continue
                cand = per.line_cand.get(ln.id)
                if cand is None or cand[0] != side:
                    if not -0.05 <= ln.along(per.foot) <= 1.05:  # a trecut pe lângă capetele liniei
                        per.line_side[ln.id] = side
                        continue
                    cand = per.line_cand[ln.id] = (side, t)
                if t - cand[1] >= self.confirm_s:
                    per.pending.append(Crossing(ln.id, 1 if side == ln.in_side() else -1, cand[1]))
                    per.line_side[ln.id] = side
                    per.line_cand.pop(ln.id, None)

            # zone: intrări / ieșiri
            now = set(zones.zones_of(per.foot))
            for z in now - per.zones:
                per.zone_enter_t[z] = t
                if per.confirmed:
                    entered.append((per, z))
            for z in per.zones - now:
                stay = t - per.zone_enter_t.pop(z, t)
                if per.confirmed:
                    exited.append((per, z, stay))
            per.zones = now

            just_confirmed = not per.confirmed and per.age >= self.min_track_s
            if just_confirmed:
                per.confirmed = True
                self.total_people += 1
                entered.extend((per, z) for z in per.zones)  # zonele în care e deja
            if per.confirmed:
                crossings.extend((per, c) for c in per.pending)
                per.pending.clear()
                out_people.append(per)
            else:
                tentative.append(per)

        # oamenii nevăzuți de prea mult timp se încheie
        ended = []
        for pid in list(self.people):
            per = self.people[pid]
            if pid not in seen and t - per.last_t > self.lost_after_s:
                del self.people[pid]
                for raw in per.raw_ids:
                    self.raw_to_person.pop(raw, None)
                if per.confirmed:
                    for z in per.zones:
                        exited.append((per, z, per.last_t - per.zone_enter_t.get(z, per.last_t)))
                    ended.append(per)

        return FrameTracks(t, wall, dt, out_people, tentative, crossings, entered, exited, ended,
                           zones, frame_size, image, gen, self.total_people, self.stitched, ignored)

    def _stitch(self, tr: Track, t: float, px_scale: float, exclude: set[int]) -> int:
        """ID nou de la ByteTrack: e cineva pierdut recent, foarte aproape? Altfel, om nou."""
        best, best_d = None, self.max_px * px_scale
        fx, fy = tr.foot
        for pid, per in self.people.items():
            if pid in exclude or per.last_t >= t:  # văzut în cadrul ăsta = nu e pierdut
                continue
            if t - per.last_t > self.gap_s:
                continue
            d = ((per.foot[0] - fx) ** 2 + (per.foot[1] - fy) ** 2) ** 0.5
            if d < best_d:
                best, best_d = pid, d
        if best is not None:
            self.stitched += 1
            return best
        pid = self.next_id
        self.next_id += 1
        self.people[pid] = Person(pid, t, t, tr.box, tr.foot, tr.conf)
        return pid

"""Zonele și liniile unei camere (config/zones/<camera_id>.json): punct-în-poligon și treceri
de linie cu direcție. Coordonatele se scalează automat dacă cadrul are altă rezoluție decât
`frame_size` din fișier."""
from dataclasses import dataclass, field

Point = tuple[float, float]
DIRECTIONS: dict[str, Point] = {"up": (0.0, -1.0), "down": (0.0, 1.0), "left": (-1.0, 0.0), "right": (1.0, 0.0)}


def point_in_polygon(p: Point, poly: list[Point]) -> bool:
    """Ray casting; punctele de pe margine pot ieși oricum, nu contează pentru picioare."""
    x, y = p
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xi = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < xi:
                inside = not inside
    return inside


def _cross(o: Point, a: Point, b: Point) -> float:
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def segments_intersect(p1: Point, p2: Point, q1: Point, q2: Point) -> bool:
    """Segmentele p1-p2 și q1-q2 se taie (strict sau cu un capăt pe celălalt segment)."""
    d1, d2 = _cross(q1, q2, p1), _cross(q1, q2, p2)
    d3, d4 = _cross(p1, p2, q1), _cross(p1, p2, q2)
    if ((d1 > 0) != (d2 > 0)) and d1 != 0 and d2 != 0 and ((d3 > 0) != (d4 > 0)) and d3 != 0 and d4 != 0:
        return True
    # capăt exact pe linie: îl numărăm doar dacă celălalt capăt e de partea cealaltă (d1 == 0 → p1 pe linie)
    if d2 == 0 and d1 != 0 and _on_segment(q1, q2, p2):
        return True
    return False


def _on_segment(a: Point, b: Point, p: Point) -> bool:
    return min(a[0], b[0]) <= p[0] <= max(a[0], b[0]) and min(a[1], b[1]) <= p[1] <= max(a[1], b[1])


def ground_point_m(p: Point, ground: dict) -> Point:
    """Punct din imagine → metri pe sol, pentru o cameră care filmează oblic, fără înclinare laterală
    (orizontul e o dreaptă orizontală, la y = `horizon_y`, de regulă deasupra cadrului):
        scara laterală pe rândul y:  s(y) = px_per_m_slope · (y − horizon_y)   [px pe metru]
        X = x / s(y)        Y = depth_m_px / (y − horizon_y)                   [metri]
    `ground` = {"horizon_y", "px_per_m_slope", "depth_m_px"}, în pixelii din `frame_size`."""
    w = p[1] - float(ground["horizon_y"])
    if w <= 0:
        raise ValueError("punctul e deasupra orizontului: nu e pe sol")
    return (p[0] / (float(ground["px_per_m_slope"]) * w), float(ground["depth_m_px"]) / w)


def ground_area_m2(polygon: list[Point], ground: dict) -> float:
    """Suprafața reală (m²) a unui poligon desenat pe sol în imagine. Transformarea e proiectivă
    (dreptele rămân drepte), deci ajunge formula ariei pe colțurile duse în metri."""
    pts = [ground_point_m(p, ground) for p in polygon]
    a = 0.0
    for i, (x1, y1) in enumerate(pts):
        x2, y2 = pts[(i + 1) % len(pts)]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


@dataclass
class Zone:
    id: str
    type: str
    polygon: list[Point]
    area_m2: float | None = None

    def contains(self, p: Point) -> bool:
        return point_in_polygon(p, self.polygon)


@dataclass
class Line:
    id: str
    type: str
    a: Point
    b: Point
    in_direction: str = "up"
    zone: str | None = None

    def signed_dist(self, p: Point) -> float:
        """Distanța (cu semn) de la p la dreapta liniei, în pixeli."""
        ax, ay = self.a
        bx, by = self.b
        n = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5 or 1.0
        return ((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)) / n

    def along(self, p: Point) -> float:
        """Proiecția lui p pe linie: 0 = capătul a, 1 = capătul b."""
        ax, ay = self.a
        bx, by = self.b
        L2 = (bx - ax) ** 2 + (by - ay) ** 2 or 1.0
        return ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / L2

    def in_side(self) -> int:
        """Semnul lui signed_dist pentru partea spre care arată in_direction."""
        dx, dy = DIRECTIONS.get(self.in_direction, (0.0, -1.0))
        ax, ay = self.a
        bx, by = self.b
        c = (bx - ax) * dy - (by - ay) * dx
        return 1 if c > 0 else -1

    def crossed(self, prev: Point, cur: Point) -> int:
        """+1 = trecere în direcția `in_direction`, -1 = în sens invers, 0 = nicio trecere."""
        if not segments_intersect(prev, cur, self.a, self.b):
            return 0
        dx, dy = DIRECTIONS.get(self.in_direction, (0.0, -1.0))
        dot = (cur[0] - prev[0]) * dx + (cur[1] - prev[1]) * dy
        return 1 if dot > 0 else -1 if dot < 0 else 0


@dataclass
class ZoneSet:
    camera_id: str
    frame_size: tuple[int, int] | None
    zones: list[Zone] = field(default_factory=list)
    lines: list[Line] = field(default_factory=list)
    params: dict = field(default_factory=dict)
    raw: dict = field(default_factory=dict)  # fișierul așa cum e (pentru desen și /zones)

    @classmethod
    def from_dict(cls, d: dict | None, camera_id: str = "") -> "ZoneSet":
        if not d:
            return cls(camera_id, None)
        zones = [Zone(z["id"], z["type"], [tuple(p) for p in z["polygon"]], z.get("area_m2"))
                 for z in d.get("zones", [])]
        lines = [Line(ln["id"], ln.get("type", "count"), tuple(ln["points"][0]), tuple(ln["points"][1]),
                      ln.get("in_direction", "up"), ln.get("zone"))
                 for ln in d.get("lines", [])]
        fs = d.get("frame_size")
        return cls(d.get("camera_id", camera_id), tuple(fs) if fs else None, zones, lines,
                   dict(d.get("params", {})), d)

    def scaled_to(self, width: int, height: int) -> "ZoneSet":
        """Aceleași zone, în pixelii unui cadru de width×height."""
        if not self.frame_size or tuple(self.frame_size) == (width, height):
            return self
        sx, sy = width / self.frame_size[0], height / self.frame_size[1]

        def sc(p):
            return (p[0] * sx, p[1] * sy)

        return ZoneSet(
            self.camera_id, (width, height),
            [Zone(z.id, z.type, [sc(p) for p in z.polygon], z.area_m2) for z in self.zones],
            [Line(ln.id, ln.type, sc(ln.a), sc(ln.b), ln.in_direction, ln.zone) for ln in self.lines],
            self.params, self.raw,
        )

    def zones_of(self, p: Point) -> list[str]:
        return [z.id for z in self.zones if z.contains(p)]

    def excluded_by(self, box) -> str | None:
        """Zona `exclude` în care cade chenarul (punctul de jos-centru SAU centrul chenarului), sau None.
        Oamenii din zonele exclude sunt ignorați de toate modulele camerei."""
        x1, y1, x2, y2 = box
        foot, center = ((x1 + x2) / 2, y2), ((x1 + x2) / 2, (y1 + y2) / 2)
        for z in self.zones:
            if z.type == "exclude" and (z.contains(foot) or z.contains(center)):
                return z.id
        return None

    def by_type(self, ztype: str) -> list[Zone]:
        return [z for z in self.zones if z.type == ztype]

    def lines_of_type(self, ltype: str) -> list[Line]:
        return [ln for ln in self.lines if ln.type == ltype]

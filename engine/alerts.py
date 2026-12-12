"""Ciclul de viață al alertelor, pentru platforma organizatorului (design/flo_v3).

Aditiv: ascultă evenimentele `type: "alert"` de pe bus (de la orice modul) și ține pentru fiecare
alertă un rând cu id, gravitate, tip, cameră, zonă, oră, durată, stare și istoricul stărilor.
Nu hotărăște CÂND apare o alertă: asta rămâne la module (regulile și pragurile lor nu se schimbă).
Stă doar în memorie (ca și capturile): la repornirea engine-ului lista e goală.

Același incident = aceeași cheie: (modul, cameră, zonă, kind, track_id) sau `alert_key` din `data`.
Dacă modulul retrimite alerta cu aceeași cheie cât timp situația continuă (cel mult MERGE_S între
două trimiteri), rândul existent se actualizează (durata, ultima captură); nu apare o alertă nouă.
`"ended": true` în `data` = situația s-a încheiat.

Zona interzisă (`kind` din ZONE_KINDS) are o singură alertă deschisă pe zonă: clipul rulează în
buclă și oamenii tot intră, deci cât timp alerta zonei nu e închisă, fiecare intrare nouă doar o
actualizează (`entries` = câte intrări, `last_entry_ts` = ora ultimei, `people_now` = câți sunt
acum în zonă). După „Rezolvat” sau „Alarmă falsă”, abia următoarea INTRARE face o alertă nouă
(actualizările omului care era deja în zonă nu o redeschid).

Captura: cadrul trimis de modul la intrarea care a creat alerta se păstrează în alertă și se dă
cu `snapshot(id)` (GET /alerts/{id}/snapshot); `blurred` spune dacă e blurat.

Stări: new (nouă) → seen (văzută) → team_sent (echipă trimisă) → resolved (rezolvată) /
false_alarm (alarmă falsă). Ultimele două închid alerta. Orice schimbare intră în `history` cu ora.
"""
import base64
import threading
import time

STATUS_LABEL = {"new": "Nouă", "seen": "Văzută", "team_sent": "Echipă trimisă",
                "resolved": "Rezolvată", "false_alarm": "Alarmă falsă"}
CLOSED = ("resolved", "false_alarm")
SEVERITY_LABEL = {"critical": "Critic", "warning": "Atenție", "info": "Info"}
# gravitatea și numele implicite pe tip (machetele lui Flo); `severity` din `data` are prioritate
KINDS = {
    "fall": ("critical", "Cădere"),
    "restricted": ("critical", "Zonă interzisă"),
    "crowd": ("warning", "Densitate periculoasă"),
    "agitation": ("warning", "Agitație"),
    "surge": ("critical", "Val în mulțime"),
    "camera_down": ("info", "Cameră oprită"),
}
ZONE_KINDS = {"restricted", "surge"}   # tipuri cu o singură alertă deschisă pe zonă (nu una pe om / pe val)
MERGE_S = 60.0      # aceeași cheie, retrimisă în atâtea secunde = același incident
ONGOING_S = 10.0    # „în desfășurare” = ultima trimitere e mai nouă de atât și nu a venit `ended`
UPDATE_EVERY_S = 1.0  # cât de des anunțăm pe /ws actualizările de durată ale aceleiași alerte
MAX_ALERTS = 500    # câte ținem în memorie (cele mai noi)
OWN_MODULE = "alerts"  # modulul sub care anunțăm schimbările pe bus


def _decode(value):
    """Un data URL (`data:image/jpeg;base64,...`) → (octeți, tip MIME); altceva → None."""
    if not isinstance(value, str) or not value.startswith("data:") or ";base64," not in value:
        return None
    head, b64 = value.split(";base64,", 1)
    try:
        return base64.b64decode(b64, validate=True), head[5:] or "image/jpeg"
    except ValueError:
        return None


def _midnight(now: float) -> float:
    t = time.localtime(now)
    return time.mktime((t.tm_year, t.tm_mon, t.tm_mday, 0, 0, 0, 0, 0, -1))


class Alerts:
    def __init__(self, camera_name=None, publish=None, capture=None):
        """`camera_name(camera_id)` → numele afișat; `publish(camera_id, zone_id, alert)` anunță
        fiecare alertă nouă sau schimbată (serverul o trimite pe /ws); `capture(snapshot_id)` →
        captura scoasă de bus din eveniment (ca alerta să-și păstreze cadrul de la intrare)."""
        self._lock = threading.Lock()
        self._alerts: dict[str, dict] = {}     # id → rând (în ordinea apariției)
        self._open: dict[tuple, str] = {}      # cheia incidentului → id-ul alertei lui
        self._seq = 0
        self._camera_name = camera_name or (lambda cid: cid)
        self._publish = publish
        self._capture = capture

    # ------------------------------------------------------------ intrarea: evenimente de pe bus
    def add(self, ev: dict):
        if ev.get("type") != "alert" or ev.get("module") == OWN_MODULE:
            return
        d = dict(ev.get("data") or {})
        ts = ev["ts"]
        kind = str(d.get("kind") or ev["module"])
        by_zone = kind in ZONE_KINDS and not d.get("alert_key")
        key = d.get("alert_key") or ((ev["module"], ev["camera_id"], ev.get("zone_id"), kind) if by_zone else
                                     (ev["module"], ev["camera_id"], ev.get("zone_id"), kind, d.get("track_id")))
        with self._lock:
            a = self._alerts.get(self._open.get(key, ""))
            if by_zone:   # o alertă pe zonă, cât timp nu e închisă
                created = a is None or a["status"] in CLOSED
                if created and d.get("event") in ("update", "exit"):
                    return   # alerta zonei e închisă: abia următoarea intrare face una nouă
            else:
                created = a is None or a["ended_ts"] is not None or ts - a["last_ts"] > MERGE_S
            if created:
                severity, label = KINDS.get(kind, ("warning", kind))
                if d.get("severity") in SEVERITY_LABEL:
                    severity = d["severity"]
                self._seq += 1
                a = {
                    "id": f"{time.strftime('%Y%m%d', time.localtime(ts))}-{self._seq:04d}",
                    "severity": severity, "kind": kind, "kind_label": str(d.get("kind_label") or label),
                    "module": ev["module"], "camera_id": ev["camera_id"], "zone_id": ev.get("zone_id"),
                    "track_id": d.get("track_id"), "ts": ts, "last_ts": ts, "ended_ts": None,
                    "reported_s": 0.0, "confidence": None, "snapshot_id": None, "events": 0,
                    "status": "new", "history": [{"status": "new", "ts": ts}], "data": {}, "_sent": 0.0,
                    "entries": 0, "last_entry_ts": ts, "by_zone": by_zone, "episode_ts": ts, "_inside": {},
                    "_snapshot": None, "blurred": None,
                }
                self._alerts[a["id"]] = a
                self._open[key] = a["id"]
                while len(self._alerts) > MAX_ALERTS:
                    del self._alerts[next(iter(self._alerts))]
            a["last_ts"], a["events"], a["data"] = ts, a["events"] + 1, d
            if not created and d.get("severity") in SEVERITY_LABEL:   # modulul a schimbat gravitatea (cădere asistată)
                a["severity"] = d["severity"]
            is_entry = created or d.get("event") == "entry"
            if is_entry:
                a["entries"], a["last_entry_ts"] = a["entries"] + 1, ts
            reported = float(d["duration_s"]) if isinstance(d.get("duration_s"), (int, float)) else 0.0
            if a["by_zone"]:   # cine e acum în zonă: om → ultima dată când modulul a vorbit despre el
                inside = a["_inside"]
                for k in [k for k, t in inside.items() if ts - t > ONGOING_S]:
                    del inside[k]   # modulul n-a mai spus nimic despre el (buclă nouă, cameră repornită)
                if d.get("ended"):
                    inside.pop(d.get("track_id"), None)
                    if not inside:
                        a["ended_ts"] = ts
                else:
                    if not inside:   # zona era goală: începe o intrare nouă
                        a["episode_ts"], a["ended_ts"] = ts - reported, None
                    inside[d.get("track_id")] = ts
            else:
                a["reported_s"] = max(a["reported_s"], reported)
                if d.get("ended"):
                    a["ended_ts"] = ts
            if isinstance(d.get("confidence"), (int, float)):
                a["confidence"] = max(a["confidence"] or 0.0, float(d["confidence"]))
            if d.get("snapshot_id"):
                a["snapshot_id"] = d["snapshot_id"]
                if a["_snapshot"] is None and self._capture is not None:   # cadrul de la intrarea care a creat alerta
                    image = _decode(self._capture(d["snapshot_id"]))
                    if image is not None:
                        a["_snapshot"], a["blurred"] = image, bool(d.get("blurred"))
            announce = created or is_entry or bool(d.get("ended")) or ts - a["_sent"] >= UPDATE_EVERY_S
            if announce:
                a["_sent"] = ts
            out = self._view(a, ts)
        if announce:
            self._announce(out)

    # ------------------------------------------------------------ butoanele: schimbarea stării
    def set_status(self, alert_id: str, status: str, by: str | None = None, now: float | None = None):
        """Întoarce alerta după schimbare; None dacă id-ul nu există. `status` greșit → ValueError."""
        if status not in STATUS_LABEL:
            raise ValueError(f"stare necunoscută: {status!r} (una din: {', '.join(STATUS_LABEL)})")
        now = time.time() if now is None else now
        with self._lock:
            a = self._alerts.get(alert_id)
            if a is None:
                return None
            changed = a["status"] != status
            if changed:
                a["status"] = status
                a["history"].append({"status": status, "ts": now, **({"by": by} if by else {})})
            out = self._view(a, now)
        if changed:
            self._announce(out)
        return out

    # ------------------------------------------------------------ ieșirea
    def get(self, alert_id: str, now: float | None = None):
        with self._lock:
            a = self._alerts.get(alert_id)
            return self._view(a, time.time() if now is None else now) if a else None

    def snapshot(self, alert_id: str):
        """Cadrul de la intrare: (octeți, tip MIME, blurat?, camera) sau None dacă alerta nu are."""
        with self._lock:
            a = self._alerts.get(alert_id)
            if a is None or a["_snapshot"] is None:
                return None
            return (*a["_snapshot"], bool(a["blurred"]), a["camera_id"])

    def list(self, since: float | None = None, active: bool = False, now: float | None = None) -> dict:
        """Alertele de azi (de la miezul nopții, ora locală) sau de la `since`, cele mai noi primele,
        cu tot cu cele închise; `active` = doar cele neînchise. Plus numărătorile pentru filtre."""
        now = time.time() if now is None else now
        since = _midnight(now) if since is None else since
        with self._lock:
            rows = [self._view(a, now) for a in self._alerts.values() if a["ts"] >= since]
        rows.sort(key=lambda r: r["ts"], reverse=True)
        counts = {
            "total": len(rows), "active": sum(not r["closed"] for r in rows), "closed": sum(r["closed"] for r in rows),
            "by_severity": {s: sum(r["severity"] == s for r in rows) for s in SEVERITY_LABEL},
            "active_by_severity": {s: sum(r["severity"] == s and not r["closed"] for r in rows) for s in SEVERITY_LABEL},
            "by_status": {s: sum(r["status"] == s for r in rows) for s in STATUS_LABEL},
        }
        if active:
            rows = [r for r in rows if not r["closed"]]
        return {"now": round(now, 2), "since": since, "counts": counts, "alerts": rows}

    def _view(self, a: dict, now: float) -> dict:
        ongoing = a["ended_ts"] is None and now - a["last_ts"] <= ONGOING_S
        end = now if ongoing else (a["ended_ts"] or a["last_ts"])
        if a["by_zone"]:   # durata intrării de acum (sau a ultimei), nu de la prima intrare din buclă
            duration = end - a["episode_ts"]
        else:
            duration = max(a["reported_s"], end - a["ts"])
        return {
            "id": a["id"],
            "severity": a["severity"], "severity_label": SEVERITY_LABEL[a["severity"]],
            "kind": a["kind"], "kind_label": a["kind_label"],
            "module": a["module"], "camera_id": a["camera_id"], "camera_name": self._camera_name(a["camera_id"]),
            "zone_id": a["zone_id"], "track_id": a["track_id"],
            "ts": a["ts"], "last_ts": a["last_ts"], "ended_ts": a["ended_ts"],
            "ongoing": ongoing, "duration_s": round(max(duration, 0.0), 1),
            "entries": a["entries"], "last_entry_ts": a["last_entry_ts"],
            "people_now": (len(a["_inside"]) if ongoing else 0) if a["by_zone"] else None,
            "status": a["status"], "status_label": STATUS_LABEL[a["status"]], "closed": a["status"] in CLOSED,
            "history": [{**h, "label": STATUS_LABEL[h["status"]]} for h in a["history"]],
            "confidence": a["confidence"], "snapshot_id": a["snapshot_id"],
            "snapshot_url": f"/alerts/{a['id']}/snapshot" if a["_snapshot"] is not None else None,
            "blurred": a["blurred"], "events": a["events"], "data": a["data"],
        }

    def _announce(self, alert: dict):
        if self._publish is not None:
            self._publish(alert["camera_id"], alert["zone_id"], alert)

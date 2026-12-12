"""Magistrala de evenimente: păstrează starea curentă (pentru /state) și trimite fiecare
eveniment tuturor clienților WebSocket (/ws). Se poate apela din orice fir.

Capturile de la alerte NU pleacă pe /state și /ws (acolo ascultă și paginile publice: /fan,
/embed/fan, /sponsor): orice câmp `snapshot` din `data` e scos din eveniment înainte de trimitere
și înlocuit cu `snapshot_id`. Captura rămâne doar în memorie (ultimele MAX_CAPTURES) și se ia cu
`capture(id)`, pe care serverul o dă doar ecranului de siguranță (`GET /ops/capture/{id}`)."""
import asyncio
import logging
import secrets
import threading
import time
from collections import OrderedDict

PRIVATE_KEY = "snapshot"     # câmpul cu captura (imagine cu oameni): nu ajunge la paginile publice
MAX_CAPTURES = 50            # câte capturi ținem în memorie (cele mai noi)


class Bus:
    def __init__(self):
        self._state: dict[tuple, dict] = {}
        self._lock = threading.Lock()
        self._clients: set[asyncio.Queue] = set()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._captures: OrderedDict[str, object] = OrderedDict()   # snapshot_id → captura (doar în memorie)
        self._listeners: list = []   # funcții care primesc fiecare eveniment (istoric, alerte)

    def bind_loop(self, loop: asyncio.AbstractEventLoop):
        self._loop = loop

    def listen(self, fn):
        """`fn(event)` e chemată la fiecare eveniment publicat (în firul care îl publică), cu
        evenimentul public (fără capturi). Doar ascultă: ce face ea nu schimbă evenimentul."""
        self._listeners.append(fn)

    def _public(self, value):
        """Copia lui `value` fără capturi: fiecare `snapshot` e mutat în memoria de capturi și
        înlocuit cu `snapshot_id` (un id greu de ghicit)."""
        if isinstance(value, dict):
            out = {}
            for k, v in value.items():
                if k == PRIVATE_KEY:
                    if v:
                        cid = secrets.token_urlsafe(12)
                        with self._lock:
                            self._captures[cid] = v
                            while len(self._captures) > MAX_CAPTURES:
                                self._captures.popitem(last=False)
                        out["snapshot_id"] = cid
                else:
                    out[k] = self._public(v)
            return out
        if isinstance(value, (list, tuple)):
            return [self._public(v) for v in value]
        return value

    def capture(self, capture_id: str):
        """Captura cu acest id (sau None). Doar pentru ecranul de siguranță."""
        with self._lock:
            return self._captures.get(capture_id)

    def publish(self, type_: str, module: str, camera_id: str, zone_id: str | None, data: dict):
        event = {"type": type_, "module": module, "camera_id": camera_id, "zone_id": zone_id,
                 "ts": time.time(), "data": self._public(data)}
        if type_ != "alert":
            with self._lock:
                self._state[(module, camera_id, zone_id)] = event
        if self._loop is not None:
            self._loop.call_soon_threadsafe(self._fanout, event)
        for fn in self._listeners:
            try:
                fn(event)
            except Exception:  # noqa: BLE001  un ascultător stricat nu oprește camera
                logging.getLogger("visualize").exception("ascultător de evenimente")
        return event

    def _fanout(self, event):
        for q in list(self._clients):
            if q.qsize() > 200:  # client blocat: aruncăm cele vechi
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            q.put_nowait(event)

    def snapshot(self) -> list[dict]:
        with self._lock:
            return list(self._state.values())

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue()
        self._clients.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue):
        self._clients.discard(q)


bus = Bus()

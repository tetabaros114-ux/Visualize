"""Magistrala de evenimente: păstrează starea curentă (pentru /state) și trimite fiecare
eveniment tuturor clienților WebSocket (/ws). Se poate apela din orice fir."""
import asyncio
import threading
import time


class Bus:
    def __init__(self):
        self._state: dict[tuple, dict] = {}
        self._lock = threading.Lock()
        self._clients: set[asyncio.Queue] = set()
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop):
        self._loop = loop

    def publish(self, type_: str, module: str, camera_id: str, zone_id: str | None, data: dict):
        event = {"type": type_, "module": module, "camera_id": camera_id, "zone_id": zone_id,
                 "ts": time.time(), "data": data}
        if type_ != "alert":
            with self._lock:
                self._state[(module, camera_id, zone_id)] = event
        if self._loop is not None:
            self._loop.call_soon_threadsafe(self._fanout, event)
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

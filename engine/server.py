"""Serverul FastAPI al engine-ului.

Pornire (din rădăcina repo-ului):
    engine/.venv/bin/uvicorn engine.server:app --host 0.0.0.0 --port 8000

Camerele pornite: variabila VIS_CAMERAS (listă cu virgulă, sau `demo` = toate cu "demo": true).
Implicit: cam_queue_many.

Endpoint-uri:
    GET  /cameras                    lista camerelor + starea lor
    POST /cameras/{id}/restart       repornește clipul de la start_s
    GET  /video/{id}                 MJPEG cu chenare, ID-uri și zone
    GET  /state                      ultima valoare pentru fiecare (modul, cameră, zonă)
    WS   /ws                         toate evenimentele, pe măsură ce apar
"""
import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from .bus import bus
from .config import load_cameras
from .pipeline import CameraPipeline

log = logging.getLogger("visualize")
CAMERAS = load_cameras()
PIPELINES: dict[str, CameraPipeline] = {}


def selected_cameras() -> list[str]:
    raw = os.environ.get("VIS_CAMERAS", "cam_queue_many").strip()
    if raw == "demo":
        return [cid for cid, c in CAMERAS.items() if c.get("demo")]
    if raw == "all":
        return list(CAMERAS)
    return [c.strip() for c in raw.split(",") if c.strip()]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    bus.bind_loop(asyncio.get_running_loop())
    for cid in selected_cameras():
        if cid not in CAMERAS:
            log.warning("camera %s nu e în cameras.json", cid)
            continue
        p = CameraPipeline(CAMERAS[cid])
        PIPELINES[cid] = p
        if not p.start():
            log.warning("camera %s nu pornește: %s", cid, p.error)
    yield
    for p in PIPELINES.values():
        p.stop()


app = FastAPI(title="VISUALIZE engine", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def _pipeline(camera_id: str) -> CameraPipeline:
    p = PIPELINES.get(camera_id)
    if p is None:
        raise HTTPException(404, f"camera {camera_id} nu rulează")
    return p


@app.get("/cameras")
def cameras():
    out = []
    for cid, cfg in CAMERAS.items():
        if cid in PIPELINES:
            out.append(PIPELINES[cid].info())
        else:
            out.append({"id": cid, "name": cfg.get("name", cid), "modules": cfg.get("modules", []),
                        "running": False, "demo": cfg.get("demo", False)})
    return out


@app.post("/cameras/{camera_id}/restart")
def restart(camera_id: str):
    p = _pipeline(camera_id)
    p.restart()
    return {"ok": True, "camera_id": camera_id, "start_s": p.cfg["start_s"]}


@app.get("/state")
def state():
    return bus.snapshot()


@app.get("/video/{camera_id}")
async def video(camera_id: str):
    p = _pipeline(camera_id)
    boundary = "frame"

    async def stream():
        last = -1
        while True:
            if p.jpeg is not None and p.jpeg_seq != last:
                last, jpg = p.jpeg_seq, p.jpeg
                yield (f"--{boundary}\r\nContent-Type: image/jpeg\r\nContent-Length: {len(jpg)}\r\n\r\n"
                       ).encode() + jpg + b"\r\n"
            await asyncio.sleep(0.02)

    return StreamingResponse(stream(), media_type=f"multipart/x-mixed-replace; boundary={boundary}",
                             headers={"Cache-Control": "no-store"})


@app.websocket("/ws")
async def ws(websocket: WebSocket):
    await websocket.accept()
    q = bus.subscribe()
    try:
        for ev in bus.snapshot():  # un ecran nou are date imediat
            await websocket.send_json(ev)
        while True:
            await websocket.send_json(await q.get())
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        bus.unsubscribe(q)

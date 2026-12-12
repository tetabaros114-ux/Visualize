"""Serverul FastAPI al engine-ului.

Pornire (din rădăcina repo-ului):
    engine/.venv/bin/uvicorn engine.server:app --host 0.0.0.0 --port 8000

Camerele pornite: variabila VIS_CAMERAS (listă cu virgulă, sau `demo` = toate cu "demo": true).
Implicit: cam_queue_many.

Endpoint-uri:
    GET  /cameras                    lista camerelor + starea lor
    POST /cameras/{id}/restart       repornește clipul de la start_s
    GET/POST /blur                   comutatorul „Blur” (implicit oprit) pe camerele cu oameni reali
    GET  /video/{id}                 MJPEG cu chenare, ID-uri și zone; ?overlay=0 = fără niciun desen
    GET  /state                      ultima valoare pentru fiecare (modul, cameră, zonă)
    WS   /ws                         toate evenimentele, pe măsură ce apar
    GET  /ops/capture/{id}           captura unei alerte (doar pentru ecranul de siguranță, vezi mai jos)
    GET  /history, /history/{id}     valori pe minut pe zone (mulțime, cozi), ultimele 60 de minute
    GET  /alerts, /alerts/{id}       alertele de azi, cu starea și istoricul stărilor
    POST /alerts/{id}/status         Văzut / Echipă trimisă / Rezolvat / Alarmă falsă
    GET  /alerts/{id}/snapshot       cadrul de la intrare al alertei (JPEG), cu chenarul omului
    GET  /system                     câte camere merg, cadrele pe secundă reale, încărcarea procesării
    GET  /frame/{id}?t=secunda       un cadru JPEG din clipul camerei (pentru desenat zone)
    GET  /zones/{id}                 zonele camerei (config/zones/<id>.json)
    POST /zones/{id}                 salvează zonele (din pagina web /tools/zones)

Cine are voie la ce:
    - public (oricine ajunge la port): /cameras, /blur, /video, /state, /ws, /history, /alerts
      (și schimbarea stării unei alerte), /system. Pe /state, /ws și /alerts nu pleacă niciodată
      capturile alertelor: `bus` scoate câmpul `snapshot` și lasă `snapshot_id`;
    - doar de pe acest calculator: /frame și /zones (uneltele din /tools, cu cadre neblurate și
      scriere în config/);
    - /ops/capture: de pe acest calculator sau cu antetul `X-Ops-Key` egal cu variabila de mediu
      VIS_OPS_KEY (dacă e setată), pentru un ecran de siguranță de pe alt calculator.
"""
import asyncio
import base64
import binascii
import hmac
import json
import logging
import os
import re
import threading
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
from urllib.parse import urlsplit

from fastapi import Body, Depends, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse

from .alerts import OWN_MODULE, Alerts
from .bus import bus
from .config import CONFIG, load_cameras, resolve_source
from .geometry import ground_area_m2
from .history import DEFAULT_MINUTES, History
from .system import system_status
from .pipeline import CameraPipeline, blur_frame, blur_heads, blur_people

log = logging.getLogger("visualize")
CAMERAS = load_cameras()
PIPELINES: dict[str, CameraPipeline] = {}


def _camera_name(camera_id: str) -> str:
    cfg = CAMERAS.get(camera_id, {})
    return cfg.get("public_name") or cfg.get("name") or camera_id


# Datele platformei organizatorului (design/flo_v3/DATE_ENGINE.md). Aditive: doar ascultă evenimentele.
history = History()
alerts = Alerts(camera_name=_camera_name,
                publish=lambda camera_id, zone_id, alert: bus.publish("alert", OWN_MODULE, camera_id, zone_id, alert),
                capture=bus.capture)
bus.listen(history.add)
bus.listen(alerts.add)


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


# ---------------------------------------------------------------- cine are voie
LOOPBACK = {"127.0.0.1", "::1", "localhost"}


def _own_hosts(request: Request) -> set[str]:
    """Numele sub care e „acest calculator” pentru conexiunea asta: loopback și adresa pe care a
    fost primită conexiunea (Mac-ul care își deschide propriul IP din rețea)."""
    server = request.scope.get("server")
    return LOOPBACK | ({server[0]} if server and server[0] else set())


def _is_local(request: Request) -> bool:
    """Cererea vine de pe calculatorul pe care rulează engine-ul și din interfața noastră:
      - adresa clientului (a conexiunii TCP, nu un antet) e loopback sau chiar adresa pe care a
        fost primită conexiunea;
      - `Host` e un nume al acestui calculator (nu un domeniu străin care arată spre el);
      - dacă browserul spune de unde vine cererea (`Origin`, `Sec-Fetch-Site`), e o pagină servită
        tot de aici, nu un site deschis întâmplător în același browser."""
    client = request.client
    own = _own_hosts(request)
    if client is None or client.host not in own:
        return False
    host = urlsplit("//" + request.headers.get("host", "")).hostname
    if host not in own:
        return False
    origin = request.headers.get("origin")
    if origin and urlsplit(origin).hostname not in own:
        return False
    return request.headers.get("sec-fetch-site") != "cross-site"


def require_local(request: Request):
    """Uneltele (/tools/*: cadre neblurate, scriere în config/) merg doar de pe acest calculator."""
    if not _is_local(request):
        raise HTTPException(403, "doar de pe calculatorul pe care rulează VISUALIZE (http://localhost:3000)")


def require_ops(request: Request):
    """Capturile alertelor: doar ecranul de siguranță (acest calculator, sau cheia VIS_OPS_KEY)."""
    key, sent = os.environ.get("VIS_OPS_KEY", ""), request.headers.get("x-ops-key", "")
    if key and sent and hmac.compare_digest(key.encode(), sent.encode()):
        return
    if not _is_local(request):
        raise HTTPException(403, "capturile alertelor se văd doar pe ecranul de siguranță")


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
                        "public_name": cfg.get("public_name"), "public_kind": cfg.get("public_kind"),
                        "running": False, "demo": cfg.get("demo", False)})
    return out


@app.post("/cameras/{camera_id}/restart")
def restart(camera_id: str):
    p = _pipeline(camera_id)
    p.restart()
    return {"ok": True, "camera_id": camera_id, "start_s": p.cfg["start_s"]}


@app.get("/blur")
def get_blur():
    """Starea comutatorului „Blur” pe camerele care îl au (cele cu `blur_people` în cameras.json)."""
    cams = {cid: p.blur_on for cid, p in PIPELINES.items() if p.cfg.get("blur_people")}
    return {"on": any(cams.values()), "available": bool(cams), "cameras": cams}


@app.post("/blur")
def set_blur(body: dict = Body(...)):
    """{"on": true|false, "camera_id": opțional}: pornește / oprește blurul (capete + blur ușor pe
    tot cadrul) în fluxul afișat, pe toate camerele cu oameni reali sau doar pe una."""
    if not isinstance(body.get("on"), bool):
        raise HTTPException(422, 'trimite {"on": true} sau {"on": false}')
    only = body.get("camera_id")
    for cid, p in PIPELINES.items():
        if only in (None, cid):
            p.set_blur(body["on"])
    return get_blur()


@app.get("/state")
def state():
    return bus.snapshot()


# ---------------------------------------------------------------- datele platformei organizatorului
@app.get("/history")
def history_all(minutes: int = DEFAULT_MINUTES):
    """Valori pe minut pentru fiecare zonă `crowd` și fiecare coadă, pe toate camerele."""
    return history.get(None, minutes)


@app.get("/history/{camera_id}")
def history_camera(camera_id: str, minutes: int = DEFAULT_MINUTES):
    if camera_id not in CAMERAS:
        raise HTTPException(404, f"camera {camera_id} nu e în cameras.json")
    h = history.get(camera_id, minutes)
    return {**{k: v for k, v in h.items() if k != "cameras"}, "camera_id": camera_id,
            "zones": h["cameras"].get(camera_id, {})}


@app.get("/alerts")
def alerts_list(active: bool = False, since: float | None = None):
    """Alertele de azi (sau de la `since`, secunde epoch), cu cele închise; `active=1` = doar cele neînchise."""
    return alerts.list(since=since, active=active)


@app.get("/alerts/{alert_id}")
def alerts_one(alert_id: str):
    a = alerts.get(alert_id)
    if a is None:
        raise HTTPException(404, f"alerta {alert_id} nu există")
    return a


@app.post("/alerts/{alert_id}/status")
def alerts_status(alert_id: str, body: dict = Body(...)):
    """{"status": "seen" | "team_sent" | "resolved" | "false_alarm" | "new", "by": opțional}."""
    try:
        a = alerts.set_status(alert_id, str(body.get("status")), by=body.get("by") or None)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    if a is None:
        raise HTTPException(404, f"alerta {alert_id} nu există")
    return a


@app.get("/alerts/{alert_id}/snapshot")
def alerts_snapshot(alert_id: str, request: Request):
    """Cadrul de la intrare al alertei, cu zona și chenarul omului. Public pentru camerele fără oameni
    reali (clipuri sintetice) și pentru capturile blurate; o captură neblurată de la o cameră cu
    oameni reali (`blur_people`) se dă doar ca /ops/capture: de pe acest calculator sau cu X-Ops-Key."""
    snap = alerts.snapshot(alert_id)
    if snap is None:
        raise HTTPException(404, f"alerta {alert_id} nu are captură")
    data, media_type, blurred, camera_id = snap
    if CAMERAS.get(camera_id, {}).get("blur_people") and not blurred:
        require_ops(request)
    return Response(data, media_type=media_type, headers={"Cache-Control": "private, max-age=3600",
                                                         "X-Blurred": "true" if blurred else "false"})


@app.get("/system")
def system():
    rows = []
    for cid, p in PIPELINES.items():
        info = p.info()
        rows.append({"id": cid, "name": info.get("name"), "public_name": info.get("public_name"),
                     "running": info.get("running"), "error": info.get("error"), "fps": info.get("proc_fps"),
                     "fps_target": p.cfg.get("proc_fps"), "people": info.get("people")})
    return system_status(rows)


@app.get("/ops/capture/{capture_id}", dependencies=[Depends(require_ops)])
def ops_capture(capture_id: str):
    """Captura unei alerte, după `snapshot_id` din eveniment. Stă doar în memorie; nu ajunge pe
    /state sau /ws. O imagine `data:<tip>;base64,...` e trimisă ca imagine, orice altceva ca JSON."""
    snap = bus.capture(capture_id)
    if snap is None:
        raise HTTPException(404, "captura nu mai e în memorie")
    if isinstance(snap, str) and snap.startswith("data:") and ";base64," in snap:
        head, b64 = snap.split(";base64,", 1)
        try:
            return Response(base64.b64decode(b64, validate=True), media_type=head[5:] or "image/jpeg",
                            headers={"Cache-Control": "no-store"})
        except (binascii.Error, ValueError):
            pass
    return Response(json.dumps({"snapshot": snap}), media_type="application/json",
                    headers={"Cache-Control": "no-store"})


@app.get("/video/{camera_id}")
async def video(camera_id: str, overlay: int = 1):
    """`overlay=0` = imaginea fără chenare, zone și contor (blurul rămâne, dacă e pornit)."""
    p = _pipeline(camera_id)
    boundary = "frame"
    plain = overlay == 0

    async def stream():
        last = -1
        while True:
            if plain:
                p.keep_plain()   # cadrul fără desen se pregătește doar cât timp îl cere cineva
            jpg, seq = (p.jpeg_plain, p.jpeg_plain_seq) if plain else (p.jpeg, p.jpeg_seq)
            if jpg is not None and seq != last:
                last = seq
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


# ---------------------------------------------------------------- unealta de zone
ZONE_TYPES = {"area", "queue", "service_line", "restricted", "corridor", "front", "inside", "crowd", "exclude"}
LINE_TYPES = {"service_line", "entry", "boundary", "count"}
DIRECTIONS = {"up", "down", "left", "right"}
CAMERA_ID_RE = re.compile(r"^[a-z0-9_]{1,64}$")
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".bmp"}
_preview_model = None
_preview_lock = threading.Lock()


def _camera_for_zones(camera_id: str) -> dict:
    """Camera cu acest id, sau prima cameră care îi folosește zonele ("zones": camera_id)."""
    if not CAMERA_ID_RE.match(camera_id):
        raise HTTPException(400, "id de cameră invalid")
    if camera_id in CAMERAS:
        return CAMERAS[camera_id]
    for c in CAMERAS.values():
        if c.get("zones") == camera_id:
            return c
    raise HTTPException(404, f"camera {camera_id} nu e în config/cameras.json")


def _read_frame(cfg: dict, t: float):
    src = resolve_source(cfg["source"])
    if isinstance(src, int):
        raise HTTPException(400, "camera live: cadrul se ia din /video")
    if Path(src).suffix.lower() in IMAGE_EXT:
        img = cv2.imread(src)
    else:
        if "://" not in src and not Path(src).exists():
            raise HTTPException(404, f"clipul lipsește: {cfg['source']}")
        cap = cv2.VideoCapture(src)
        fps = cfg.get("fps") or cap.get(cv2.CAP_PROP_FPS) or 25
        cap.set(cv2.CAP_PROP_POS_FRAMES, round(t * fps))
        ok, img = cap.read()
        cap.release()
        if not ok:
            raise HTTPException(404, f"nu există cadru la {t} s")
    if img is None:
        raise HTTPException(500, "cadrul nu se poate citi")
    if cfg.get("resize_to"):
        img = cv2.resize(img, tuple(cfg["resize_to"]), interpolation=cv2.INTER_AREA)
    return img


def _preview_boxes(img, imgsz: int, conf: float) -> list:
    """Chenarele oamenilor dintr-un singur cadru (fără tracking), pentru previzualizarea blurului."""
    global _preview_model
    from .detector import DEVICE, _INFER_LOCK  # noqa: PLC0415
    from ultralytics import YOLO  # noqa: PLC0415

    with _preview_lock:
        if _preview_model is None:
            from .config import MODELS  # noqa: PLC0415
            _preview_model = YOLO(str(MODELS / "yolo26s.pt"))
    with _INFER_LOCK:
        r = _preview_model.predict(img, classes=[0], conf=conf, imgsz=imgsz, device=DEVICE, verbose=False)[0]
    return [tuple(map(float, b)) for b in r.boxes.xyxy.cpu().numpy()]


def _blur_like_stream(img, cfg: dict, light: float | None = None):
    """Cadrul blurat ca în fluxul afișat al camerei (`blur_people` din cameras.json). La "heads"
    detecția se face cu aceleași setări ca în flux (imgsz, conf), ca previzualizarea să fie cinstită."""
    from .config import CAMERA_DEFAULTS as D  # noqa: PLC0415
    from .detector import Track  # noqa: PLC0415

    mode = cfg.get("blur_people")
    sigma = cfg.get("blur_sigma", D["blur_sigma"])
    if mode == "full":
        return blur_frame(img, sigma), "full"
    if mode == "heads":
        boxes = _preview_boxes(img, cfg.get("imgsz", D["imgsz"]), cfg.get("conf", D["conf"]))
        lvl = cfg.get("blur_light_sigma", D["blur_light_sigma"]) if light is None else light
        return blur_heads(img, boxes, lvl, cfg.get("blur_head_frac", D["blur_head_frac"]), sigma), "heads"
    blur_people(img, [Track(None, b, 1.0) for b in _preview_boxes(img, 1280, 0.15)])
    return img, "boxes"


@app.get("/frame/{camera_id}", dependencies=[Depends(require_local)])
def frame(camera_id: str, request: Request, t: float = 0.0, raw: bool = False, light: float | None = None,
          stream: bool = False):
    """Un cadru din clipul camerei, la secunda t. Doar pentru cereri de pe acest calculator
    (`require_local`). Cadrul stă doar în memorie (nu se scrie pe disc, `Cache-Control: no-store`).
      - ca în fluxul afișat: neblurat, dacă comutatorul „Blur” al camerei e oprit (implicit);
      - cu „Blur” pornit: blurat; `raw=1` îl dă totuși neblurat pentru unealta de zone, doar
        pentru cereri de pe acest calculator (localhost);
      - `light=<fracție din lățime>`: previzualizarea blurului cu acel nivel (/tools/blur);
      - `stream=1`: la mărimea și calitatea JPEG a fluxului afișat."""
    cfg = _camera_for_zones(camera_id)
    img = _read_frame(cfg, max(0.0, t))
    blurred = "none"
    if light is not None and not 0.0 <= light <= 0.05:
        raise HTTPException(422, "light trebuie să fie între 0 și 0.05 (fracție din lățimea cadrului)")
    if cfg.get("blur_people"):
        p = PIPELINES.get(cfg["id"])
        blur_on = p.blur_on if p is not None else bool(cfg.get("blur_on"))
        local = _is_local(request)
        # blurat dacă se cere o previzualizare a blurului (light=) sau dacă comutatorul „Blur” e pornit
        if light is not None or (blur_on and not (raw and local)):
            img, blurred = _blur_like_stream(img, cfg, light)
    quality = 90
    if stream:
        from .config import CAMERA_DEFAULTS as D  # noqa: PLC0415
        sw = cfg.get("stream_width", D["stream_width"])
        if sw and img.shape[1] > sw:
            img = cv2.resize(img, (sw, int(img.shape[0] * sw / img.shape[1])), interpolation=cv2.INTER_AREA)
        quality = cfg.get("jpeg_quality", D["jpeg_quality"])
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    h, w = img.shape[:2]
    return Response(buf.tobytes(), media_type="image/jpeg",
                    headers={"Cache-Control": "no-store", "X-Frame-Width": str(w), "X-Frame-Height": str(h),
                             "X-Frame-Blur": blurred,
                             "Access-Control-Expose-Headers": "X-Frame-Width, X-Frame-Height, X-Frame-Blur"})


def _zones_path(camera_id: str) -> Path:
    if not CAMERA_ID_RE.match(camera_id):
        raise HTTPException(400, "id de cameră invalid")
    return CONFIG / "zones" / f"{camera_id}.json"


@app.get("/zones/{camera_id}", dependencies=[Depends(require_local)])
def get_zones(camera_id: str):
    path = _zones_path(camera_id)
    if not path.exists():
        return {"camera_id": camera_id, "frame_size": None, "zones": [], "lines": [], "params": {}}
    return json.loads(path.read_text())


def _point(p):
    if not (isinstance(p, list) and len(p) == 2 and all(isinstance(v, (int, float)) for v in p)):
        raise HTTPException(422, f"punct invalid: {p}")
    return [round(float(p[0]), 1), round(float(p[1]), 1)]


@app.post("/zones/{camera_id}", dependencies=[Depends(require_local)])
def save_zones(camera_id: str, body: dict = Body(...)):
    path = _zones_path(camera_id)
    try:
        cfg = _camera_for_zones(camera_id)
    except HTTPException:
        cfg = {}
    fs = body.get("frame_size")
    if not (isinstance(fs, list) and len(fs) == 2 and all(isinstance(v, int) and v > 0 for v in fs)):
        raise HTTPException(422, "frame_size trebuie să fie [lățime, înălțime]")
    zones, lines, ids = [], [], set()
    old = json.loads(path.read_text()) if path.exists() else {}
    ground = (old.get("params") or {}).get("ground")  # calibrarea solului: area_m2 se calculează singură
    areas = {}
    for z in body.get("zones", []):
        if z.get("type") not in ZONE_TYPES or not z.get("id") or z["id"] in ids:
            raise HTTPException(422, f"zonă invalidă: {z.get('id')} ({z.get('type')})")
        poly = [_point(p) for p in z.get("polygon", [])]
        if len(poly) < 3:
            raise HTTPException(422, f"zona {z['id']} are mai puțin de 3 colțuri")
        extra = {k: v for k, v in z.items() if k not in ("id", "type", "polygon", "area_m2")}
        out = {"id": str(z["id"]), "type": z["type"], "polygon": poly, **extra}  # păstrăm world_xy_m, note…
        if z.get("area_m2") is not None:
            out["area_m2"] = float(z["area_m2"])
        if z["type"] == "crowd" and ground:
            try:  # în pixelii fișierului (calibrarea e în frame_size-ul lui)
                ofs = old.get("frame_size") or fs
                scaled = [(p[0] * ofs[0] / fs[0], p[1] * ofs[1] / fs[1]) for p in poly]
                out["area_m2"] = areas[out["id"]] = round(ground_area_m2(scaled, ground), 1)
            except (ValueError, KeyError, TypeError, ZeroDivisionError) as e:
                raise HTTPException(422, f"zona crowd {z['id']}: suprafața nu se poate calcula ({e})") from e
        if z["type"] == "crowd" and not out.get("area_m2"):
            raise HTTPException(422, f"zona crowd {z['id']} are nevoie de area_m2")
        ids.add(out["id"])
        zones.append(out)
    for ln in body.get("lines", []):
        if ln.get("type") not in LINE_TYPES or not ln.get("id") or ln["id"] in ids:
            raise HTTPException(422, f"linie invalidă: {ln.get('id')} ({ln.get('type')})")
        pts = [_point(p) for p in ln.get("points", [])]
        if len(pts) != 2:
            raise HTTPException(422, f"linia {ln['id']} trebuie să aibă exact 2 capete")
        extra = {k: v for k, v in ln.items() if k not in ("id", "type", "points", "in_direction", "zone")}
        out = {"id": str(ln["id"]), "type": ln["type"], "points": pts, **extra,
               "in_direction": ln.get("in_direction") if ln.get("in_direction") in DIRECTIONS else "up"}
        if ln.get("zone"):
            out["zone"] = str(ln["zone"])
        ids.add(out["id"])
        lines.append(out)
    # păstrăm ce nu ține de desen (params, calibration, source_zones…)
    data = old
    data.update({"camera_id": camera_id, "frame_size": fs,
                 "module": data.get("module") or (cfg.get("modules") or [""])[0],
                 "zones": zones, "lines": lines})
    data.setdefault("params", {})
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    for p in PIPELINES.values():  # camerele care rulează văd zonele noi imediat
        if (p.cfg.get("zones") or p.id) == camera_id:
            p.set_zones(data)
    return {"ok": True, "path": str(path.relative_to(CONFIG.parent)), "zones": len(zones), "lines": len(lines),
            "areas_m2": areas}

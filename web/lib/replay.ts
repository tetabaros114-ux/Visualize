import type { CameraInfo, EngineEvent } from "./engine";

/* Modul „replay” (NEXT_PUBLIC_REPLAY=1): site-ul merge fără engine, din ce a înregistrat
   engine/tools/record_replay.py în public/replay/ (aceleași căi ca la engine):
     /replay/cameras                  lista camerelor, ca GET /cameras, plus `replay`
     /replay/<camera_id>/events.json  toate evenimentele, cu `t` = secunde de la începutul video-ului
     /replay/<camera_id>/video.mp4    fluxul cu chenare și zone
     /replay/video/<camera_id>        primul cadru (ce primește un <img src=".../video/<id>">)
   Un singur ceas pe cameră: poziția = (acum − începutul) mod durata. Din el ies și evenimentele
   (cu `ts` = momentul de acum, ca „proaspăt” / „acum X s” să meargă la fel), și poziția video-ului.
   Începutul stă în sessionStorage, deci paginile și iframe-urile din aceeași filă sunt în același
   moment al înregistrării, iar trecerea de la o pagină la alta nu o ia de la capăt.
   La sfârșitul buclei totul pornește din nou de la zero, exact ca la o repornire a camerei. */

export const REPLAY = process.env.NEXT_PUBLIC_REPLAY === "1";
export const REPLAY_BASE = "/replay";
export const REPLAY_NOTE = "Date înregistrate din motorul VISUALIZE";

const TICK_MS = 100; // cât de des verificăm ce evenimente au „sosit”
const VIDEO_DRIFT_S = 0.4; // video-ul e readus la ceas dacă s-a depărtat cu mai mult
const RETRY_MS = 3000;
const EPOCH_KEY = "vz-replay-start";

type Recorded = Pick<EngineEvent, "type" | "module" | "zone_id" | "data"> & { t: number };
type ReplayInfo = { duration_s: number; t0: number; video: string | null; poster: string | null; events: string };
export type ReplayCamera = CameraInfo & { replay: ReplayInfo };
type Track = { cam: ReplayCamera; events: Recorded[]; start: number; loop: number; next: number };
type Sink = (events: EngineEvent[], connected: boolean) => void;

const tracks = new Map<string, Track>();
const videos = new Map<HTMLVideoElement, string>();
let sink: Sink | null = null;
let started = false;
let ticks = 0;
let blurOn = false;
let camerasPromise: Promise<ReplayCamera[]> | null = null;

/** Lista camerelor înregistrate (o singură cerere, păstrată). */
export function replayCameras(): Promise<ReplayCamera[]> {
  camerasPromise ??= fetch(`${REPLAY_BASE}/cameras`)
    .then((r) => {
      if (!r.ok) throw new Error(`${REPLAY_BASE}/cameras: ${r.status}`);
      return r.json() as Promise<ReplayCamera[]>;
    })
    .catch((e) => {
      camerasPromise = null;
      throw e;
    });
  return camerasPromise;
}

export const replayVideoSrc = (id: string) => `${REPLAY_BASE}/${id}/video.mp4`;
export const replayPosterSrc = (id: string) => `${REPLAY_BASE}/video/${id}`;

/* --- ceasul --- */

function readStart(id: string): number {
  try {
    const v = Number(sessionStorage.getItem(`${EPOCH_KEY}:${id}`) ?? sessionStorage.getItem(EPOCH_KEY));
    if (v > 0) return v;
    const now = Date.now();
    sessionStorage.setItem(EPOCH_KEY, String(now));
    return now;
  } catch {
    return Date.now(); // fără sessionStorage: fiecare pagină are ceasul ei
  }
}

/** Unde e camera în înregistrare: a câta buclă și secunda din buclă. */
function position(tr: Track, now = Date.now()) {
  const dur = tr.cam.replay.duration_s;
  const s = Math.max(0, (now - tr.start) / 1000);
  const loop = Math.floor(s / dur);
  return { loop, t: s - loop * dur };
}

/* --- evenimentele --- */

/** Timpii din `data` (de ex. `since` și intervalele pâlniei) sunt din ziua înregistrării: îi mutăm
 *  în prezent. Începuturile de interval rămân aliniate (la minut / la `interval_s`). */
function shiftTimes(v: unknown, t0: number, delta: number, step = 0): unknown {
  if (typeof v === "number") {
    if (Math.abs(v - t0) > 86400) return v; // nu e un moment din înregistrare
    return step ? Math.floor((v + delta) / step) * step : v + delta;
  }
  if (Array.isArray(v)) return v.map((x) => shiftTimes(x, t0, delta, step));
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) {
      const interval = Number(o.interval_s) || 900;
      const bucket = k === "history_1m" ? 60 : k === "history" || k === "interval_start" ? interval : step;
      out[k] = shiftTimes(x, t0, delta, bucket);
    }
    return out;
  }
  return v;
}

function toEvent(tr: Track, ev: Recorded): EngineEvent {
  const { duration_s, t0 } = tr.cam.replay;
  const loopStart = tr.start / 1000 + tr.loop * duration_s;
  const data = shiftTimes(ev.data, t0, loopStart - t0) as Record<string, unknown>;
  // comutatorul „Blur”: starea e cea aleasă aici (video-ul înregistrat nu se schimbă)
  if (ev.module === "camera" && "blur_on" in data) data.blur_on = blurOn && Boolean(data.blur_available);
  return { type: ev.type, module: ev.module, camera_id: tr.cam.id, zone_id: ev.zone_id, ts: loopStart + ev.t, data };
}

function tick() {
  const now = Date.now();
  const batch: EngineEvent[] = [];
  for (const tr of tracks.values()) {
    const { loop, t } = position(tr, now);
    if (loop !== tr.loop) {
      tr.loop = loop; // bucla a luat-o de la capăt (sau camera a fost repornită)
      tr.next = 0;
    }
    while (tr.next < tr.events.length && tr.events[tr.next].t <= t) batch.push(toEvent(tr, tr.events[tr.next++]));
  }
  if (batch.length) sink?.(batch, true);
  if (++ticks % 10 === 0) for (const [video, id] of videos) syncVideo(video, id);
}

async function load() {
  try {
    const cams = await replayCameras();
    await Promise.all(
      cams.map(async (cam) => {
        const r = await fetch(cam.replay.events);
        if (!r.ok) throw new Error(`${cam.replay.events}: ${r.status}`);
        const rec = (await r.json()) as { events: Recorded[] };
        tracks.set(cam.id, { cam, events: rec.events, start: readStart(cam.id), loop: -1, next: 0 });
      }),
    );
    sink?.([], true);
    tick();
    setInterval(tick, TICK_MS);
  } catch {
    sink?.([], false);
    setTimeout(load, RETRY_MS);
  }
}

/** Pornește redarea (o singură dată); evenimentele ajung la `push`, ca de pe WebSocket. */
export function replayStart(push: Sink) {
  sink = push;
  if (started || typeof window === "undefined") return;
  started = true;
  // „Repornește demo-ul” apăsat în altă pagină / alt iframe din aceeași filă
  window.addEventListener("storage", (e) => {
    if (!e.key?.startsWith(EPOCH_KEY)) return;
    for (const tr of tracks.values()) rewind(tr, readStart(tr.cam.id));
  });
  showNote();
  watchImages();
  load();
}

function rewind(tr: Track, start: number) {
  if (tr.start === start) return;
  tr.start = start;
  tr.loop = -1; // tick-ul următor trimite din nou evenimentele de la începutul buclei
  for (const [video, id] of videos) if (id === tr.cam.id) syncVideo(video, id, true);
}

/** „Repornește demo-ul”: camera o ia de la început, cu totalurile de la zero. */
export function replayRestart(id: string) {
  const now = Date.now();
  try {
    sessionStorage.setItem(`${EPOCH_KEY}:${id}`, String(now));
  } catch {}
  const tr = tracks.get(id);
  if (tr) rewind(tr, now);
}

export function replaySetBlur(on: boolean) {
  blurOn = on;
}

/* --- video --- */

function syncVideo(video: HTMLVideoElement, id: string, force = false) {
  const tr = tracks.get(id);
  if (!tr || !(video.duration > 0)) return;
  const dur = tr.cam.replay.duration_s;
  const { t } = position(tr);
  let d = video.currentTime - t;
  if (d > dur / 2) d -= dur;
  if (d < -dur / 2) d += dur;
  if (force || Math.abs(d) > VIDEO_DRIFT_S) video.currentTime = Math.min(t, Math.max(0, video.duration - 0.05));
  if (video.paused) video.play().catch(() => {});
}

/** Leagă un <video> de ceasul camerei: pornește din momentul curent și rămâne sincron cu evenimentele. */
export function attachReplayVideo(video: HTMLVideoElement, id: string): () => void {
  videos.set(video, id);
  const ready = () => syncVideo(video, id, true);
  video.addEventListener("loadedmetadata", ready);
  if (video.readyState >= 1) ready();
  return () => {
    videos.delete(video);
    video.removeEventListener("loadedmetadata", ready);
  };
}

/* Paginile afișează fluxul cu <img src="{engineUrl()}/video/{id}"> (MJPEG). În replay, la adresa
   aceea e primul cadru; aici punem peste fiecare astfel de <img> video-ul înregistrat, cu aceleași
   clase, fără ca pagina să știe. Componenta VideoTile face același lucru direct în React. */
const VIDEO_IMG = new RegExp(`${REPLAY_BASE}/video/([^/?#]+)`);
const swapped = new Map<HTMLImageElement, { id: string; video: HTMLVideoElement; detach: () => void }>();

function scanImages() {
  for (const [img, s] of swapped) {
    const id = VIDEO_IMG.exec(img.getAttribute("src") ?? "")?.[1];
    if (img.isConnected && id === s.id) {
      if (s.video.className !== img.className) s.video.className = img.className;
      continue;
    }
    s.detach();
    s.video.remove();
    swapped.delete(img);
    img.style.display = "";
  }
  document.querySelectorAll<HTMLImageElement>(`img[src*="${REPLAY_BASE}/video/"]`).forEach((img) => {
    const id = VIDEO_IMG.exec(img.getAttribute("src") ?? "")?.[1];
    if (!id || swapped.has(img)) return;
    const video = document.createElement("video");
    video.muted = video.loop = video.playsInline = video.autoplay = true;
    video.preload = "auto";
    video.poster = replayPosterSrc(id);
    video.className = img.className;
    if (img.alt) video.setAttribute("aria-label", img.alt);
    video.src = replayVideoSrc(id);
    img.after(video);
    img.style.display = "none";
    swapped.set(img, { id, video, detach: attachReplayVideo(video, id) });
  });
}

function watchImages() {
  let queued = false;
  const scan = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scanImages();
    });
  };
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "class"] });
  scan();
}

/* --- nota de sus --- */

function showNote() {
  if (window.top !== window.self || document.getElementById("vz-replay-note")) return; // nu și în iframe-uri
  const note = document.createElement("p");
  note.id = "vz-replay-note";
  note.className = "print:hidden";
  note.setAttribute("role", "note");
  note.textContent = REPLAY_NOTE;
  note.style.cssText =
    "flex:none;margin:0;padding:3px 12px;background:#1D1D1F;color:rgba(245,245,247,.72);" +
    "border-bottom:1px solid rgba(245,245,247,.08);font-size:12px;line-height:16px;text-align:center;letter-spacing:.02em";
  document.body.prepend(note);
}

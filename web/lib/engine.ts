"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { REPLAY, REPLAY_BASE, replayCameras, replayRestart, replaySetBlur, replayStart } from "./replay";

/** Adresa engine-ului pentru datele publice (/state, /cameras, /video, /blur, repornire, /ws):
 *  același domeniu ca site-ul, prin rewrite-urile din next.config.ts (/engine/...). Așa site-ul
 *  merge și printr-un link public (tunel) spre portul 3000. NEXT_PUBLIC_ENGINE_URL o înlocuiește.
 *  În replay (NEXT_PUBLIC_REPLAY=1, fără engine): /replay, fișierele înregistrate (lib/replay.ts). */
export function engineUrl(): string {
  if (REPLAY) return REPLAY_BASE;
  return process.env.NEXT_PUBLIC_ENGINE_URL || "/engine";
}

/** Engine-ul direct, pe portul 8000: doar pentru uneltele din /tools (/frame, /zones), care merg
 *  numai de pe calculatorul pe care rulează VISUALIZE și nu trec prin proxy. */
export function engineLocalUrl(): string {
  if (process.env.NEXT_PUBLIC_ENGINE_URL) return process.env.NEXT_PUBLIC_ENGINE_URL;
  if (typeof window === "undefined") return "http://localhost:8000";
  return `${window.location.protocol}//${window.location.hostname}:8000`;
}

export type EngineEvent = {
  type: "metric" | "alert" | "status";
  module: string;
  camera_id: string;
  zone_id: string | null;
  ts: number;
  data: Record<string, unknown>;
};

export type CameraInfo = {
  id: string;
  name: string;
  modules: string[];
  running: boolean;
  error?: string | null;
  people?: number;
  proc_fps?: number;
  pos_s?: number;
  credit?: string | null;
  public_name?: string | null;
  public_kind?: string | null;
  blur_people?: string | boolean | null;
  blur_on?: boolean;
};

/* --- datele modulelor (schema din CLAUDE.md) --- */
export type ToiletsData = {
  people: number;
  at_least: boolean;
  people_yolo: number;
  people_by_length: number | null;
  /** null când coada nu numără plecări (`count_departures` false): se afișează doar oamenii. */
  served_total: number | null;
  served_per_min: number | null;
  rate_source: "default" | "blend" | "measured" | "off";
  est_wait_min: number | null;
};

export type BoothBucket = { start: number; passersby: number; stopped: number; entered: number };

export type BoothData = {
  passersby: number;
  stopped: number;
  entered: number;
  stop_rate: number | null;
  enter_rate: number | null;
  avg_dwell_s: number | null;
  stopped_front_only: number;
  in_front: number;
  inside: number;
  interval_s: number;
  history: BoothBucket[];
  history_1m: BoothBucket[];
  since: number;
};

export type CrowdData = {
  /** oameni văzuți în zonă (media pe ~3 s); YOLO nu-i vede pe toți, deci e un minim */
  people: number;
  people_now?: number;
  area_m2: number | null;
  /** oameni/m²; null dacă zona nu are suprafață */
  density: number | null;
  level: "green" | "yellow" | "red" | null;
  at_least?: boolean;
  density_yellow?: number;
  density_red?: number;
  /** agitația nu e încă implementată în engine: null / false */
  agitation?: number | null;
  agitated?: boolean;
};

/** Ultimele evenimente ale unui modul, câte unul pe (cameră, zonă). */
export function eventsOf<T>(latest: Record<string, EngineEvent>, module: string, type = "metric") {
  return Object.values(latest)
    .filter((e) => e.module === module && e.type === type)
    .map((e) => ({ ...e, data: e.data as T }));
}

/** Ceas care se actualizează (pentru „acum X s” și date vechi). */
export function useNow(everyMs = 1000): number {
  // 0 la randarea pe server (fără Date.now() în prerender); ceasul real pornește în browser
  const [now, setNow] = useState(0);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [everyMs]);
  return now;
}

/** Un eveniment e „proaspăt” dacă a venit în ultimele `maxAgeS` secunde. */
export const isFresh = (ts: number, now: number, maxAgeS = 15) => !now || now / 1000 - ts < maxAgeS;

/* --- o singură conexiune, partajată de toate componentele: WebSocket-ul /ws, iar dacă nu trece
   (proxy sau tunel fără WebSocket), /state citit o dată pe secundă. /state are ultima valoare a
   fiecărei măsurători, nu și alertele (acelea vin doar pe WebSocket). --- */
type Store = { connected: boolean; latest: Record<string, EngineEvent> };
let store: Store = { connected: false, latest: {} };
const listeners = new Set<() => void>();
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let poll: ReturnType<typeof setInterval> | null = null;
let slow: ReturnType<typeof setTimeout> | null = null;

const POLL_MS = 1000; // cât de des citim /state cât timp nu avem WebSocket
const WS_WAIT_MS = 3000; // WebSocket-ul nu s-a deschis în atât: pornim citirea /state
const WS_RETRY_MS = 5000; // reîncercăm WebSocket-ul (citirea /state merge între timp)

const key = (e: EngineEvent) => `${e.module}|${e.camera_id}|${e.zone_id ?? ""}`;
const emit = () => listeners.forEach((l) => l());
const wsOpen = () => socket !== null && socket.readyState === WebSocket.OPEN;

function wsUrl(): string {
  const base = engineUrl();
  return (/^https?:/.test(base) ? base : window.location.origin + base).replace(/^http/, "ws") + "/ws";
}

async function pollState() {
  try {
    const r = await fetch(engineUrl() + "/state", { cache: "no-store" });
    if (!r.ok) throw new Error(`/state: ${r.status}`);
    const events = (await r.json()) as EngineEvent[];
    if (wsOpen() || !poll) return; // între timp a pornit WebSocket-ul sau nu mai ascultă nimeni
    const latest = { ...store.latest };
    for (const ev of events) latest[key(ev)] = ev;
    store = { connected: true, latest };
    emit();
  } catch {
    if (!wsOpen() && store.connected) {
      store = { ...store, connected: false };
      emit();
    }
  }
}

function startPolling() {
  if (poll || wsOpen() || !listeners.size) return;
  poll = setInterval(pollState, POLL_MS);
  pollState();
}

function stopPolling() {
  if (poll) clearInterval(poll);
  poll = null;
}

function connect() {
  if (typeof window === "undefined") return;
  if (REPLAY) {
    // fără engine: evenimentele înregistrate, redate în buclă, intră în același magazin
    replayStart((events, connected) => {
      const latest = events.length ? { ...store.latest } : store.latest;
      for (const ev of events) latest[key(ev)] = ev;
      store = { connected, latest };
      emit();
    });
    return;
  }
  if (socket) return;
  let ws: WebSocket;
  try {
    ws = new WebSocket(wsUrl());
  } catch {
    startPolling();
    return;
  }
  socket = ws;
  if (slow) clearTimeout(slow);
  slow = setTimeout(startPolling, WS_WAIT_MS);
  ws.onopen = () => {
    stopPolling();
    store = { ...store, connected: true };
    emit();
  };
  ws.onmessage = (m) => {
    const ev = JSON.parse(m.data) as EngineEvent;
    store = { ...store, latest: { ...store.latest, [key(ev)]: ev } };
    emit();
  };
  ws.onclose = () => {
    socket = null;
    if (slow) clearTimeout(slow);
    slow = null;
    if (!listeners.size) {
      store = { ...store, connected: false };
      emit();
      return;
    }
    startPolling(); // fără WebSocket: datele vin din /state; `connected` îl hotărăște citirea
    if (!retry) retry = setTimeout(() => ((retry = null), connect()), WS_RETRY_MS);
  };
}

function subscribe(l: () => void) {
  listeners.add(l);
  connect();
  return () => {
    listeners.delete(l);
    if (!listeners.size) stopPolling();
  };
}

const serverStore: Store = { connected: false, latest: {} };

export function useEngine(): Store {
  return useSyncExternalStore(subscribe, () => store, () => serverStore);
}

export function useCameras(refreshMs = 3000): CameraInfo[] {
  const [cams, setCams] = useState<CameraInfo[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      (REPLAY ? replayCameras() : fetch(engineUrl() + "/cameras").then((r) => r.json() as Promise<CameraInfo[]>))
        .then((c) => alive && setCams(c))
        .catch(() => alive && setCams([]));
    load();
    if (REPLAY) return () => void (alive = false); // lista înregistrată nu se schimbă
    const t = setInterval(load, refreshMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [refreshMs]);
  return cams;
}

export function restartCamera(id: string) {
  if (REPLAY) {
    replayRestart(id); // redarea camerei pornește de la început
    return Promise.resolve(new Response(null, { status: 200 }));
  }
  return fetch(`${engineUrl()}/cameras/${id}/restart`, { method: "POST" });
}

/** Comutatorul „Blur”: pornește / oprește blurul pe toate camerele cu oameni reali. */
export function setBlur(on: boolean) {
  if (REPLAY) {
    replaySetBlur(on);
    return Promise.resolve(new Response(null, { status: 200 }));
  }
  return fetch(`${engineUrl()}/blur`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ on }),
  });
}

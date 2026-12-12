"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/** Adresa engine-ului: NEXT_PUBLIC_ENGINE_URL sau același host, portul 8000. */
export function engineUrl(): string {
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

/* --- o singură conexiune WebSocket, partajată de toate componentele --- */
type Store = { connected: boolean; latest: Record<string, EngineEvent> };
let store: Store = { connected: false, latest: {} };
const listeners = new Set<() => void>();
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;

const key = (e: EngineEvent) => `${e.module}|${e.camera_id}|${e.zone_id ?? ""}`;
const emit = () => listeners.forEach((l) => l());

function connect() {
  if (socket || typeof window === "undefined") return;
  const ws = new WebSocket(engineUrl().replace(/^http/, "ws") + "/ws");
  socket = ws;
  ws.onopen = () => {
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
    store = { ...store, connected: false };
    emit();
    if (listeners.size && !retry) retry = setTimeout(() => ((retry = null), connect()), 1500);
  };
}

function subscribe(l: () => void) {
  listeners.add(l);
  connect();
  return () => listeners.delete(l);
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
      fetch(engineUrl() + "/cameras")
        .then((r) => r.json())
        .then((c) => alive && setCams(c))
        .catch(() => alive && setCams([]));
    load();
    const t = setInterval(load, refreshMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [refreshMs]);
  return cams;
}

export function restartCamera(id: string) {
  return fetch(`${engineUrl()}/cameras/${id}/restart`, { method: "POST" });
}

/** Comutatorul „Blur”: pornește / oprește blurul pe toate camerele cu oameni reali. */
export function setBlur(on: boolean) {
  return fetch(`${engineUrl()}/blur`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ on }),
  });
}

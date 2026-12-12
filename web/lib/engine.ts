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
};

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

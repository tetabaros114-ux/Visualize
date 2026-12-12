"use client";

import { useSyncExternalStore } from "react";
import { engineUrl } from "./engine";
import { REPLAY, replayGet } from "./replay";

/* Datele noi ale engine-ului pentru platforma organizatorului (design/flo_v3/DATE_ENGINE.md):
   - GET /history?minutes=N  valori pe minut pe zone (mulțime, cozi): graficele, variațiile „față de
                              acum 10 min”, tendința la cozi;
   - GET /system             câte camere merg, cadrele pe secundă, încărcarea procesării (load_pct).
   Fiecare se citește o singură dată pentru toate componentele. Dacă engine-ul nu le are încă
   (404), `available` e false și elementele care depind de ele nu se afișează. */

export type CrowdPoint = { t: number; n: number; density: number | null; density_max?: number | null; people: number | null; level: string | null };
export type QueuePoint = {
  t: number;
  n: number;
  people: number | null;
  people_max?: number | null;
  est_wait_min: number | null;
  served_per_min: number | null;
  departures: number | null;
};
type Series = { module: string; points: (CrowdPoint & QueuePoint)[] };
export type History = { now: number; current: number; minutes: number; step_s: number; cameras: Record<string, Record<string, Series>> };
export type SystemCam = { id: string; running: boolean; fps: number; fps_target: number; load_pct: number | null; people?: number | null };
export type SystemStatus = { ts: number; cameras_total: number; cameras_running: number; load_pct: number | null; cameras: SystemCam[] };

/* ---------- un mic magazin care citește un URL la interval, cât timp e cineva abonat ---------- */
type Res<T> = { available: boolean; loaded: boolean; data: T | null };
function poller<T>(url: () => string, everyMs: number) {
  let state: Res<T> = { available: false, loaded: false, data: null };
  const ls = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | null = null;
  let skipUntil = 0; // după un răspuns de eroare (engine fără endpoint), reîncercăm mai rar
  const load = async () => {
    if (Date.now() < skipUntil) return;
    try {
      let data: T;
      if (REPLAY) data = await replayGet<T>(url()); // înregistrat de record_replay (lipsește = ca un 404)
      else {
        const r = await fetch(engineUrl() + url(), { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        data = (await r.json()) as T;
      }
      state = { available: true, loaded: true, data };
    } catch {
      skipUntil = Date.now() + (REPLAY ? 600_000 : 30_000);
      state = { ...state, loaded: true, available: state.data != null && state.available };
    }
    ls.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    ls.add(l);
    if (!timer) {
      load();
      timer = setInterval(load, everyMs);
    }
    return () => {
      ls.delete(l);
      if (!ls.size && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  };
  const none: Res<T> = { available: false, loaded: false, data: null };
  const idle = () => () => {};
  /* `enabled` false = nu citește nimic (ca să nu cerem toată ziua decât când e aleasă „Azi”) */
  return (enabled = true) => useSyncExternalStore(enabled ? subscribe : idle, () => (enabled ? state : none), () => none);
}

const sinceMidnightMin = () => {
  const d = new Date();
  return Math.max(60, d.getHours() * 60 + d.getMinutes() + 1);
};

const useHistoryHour = poller<History>(() => "/history?minutes=60", 15_000);
const useHistoryDay = poller<History>(() => `/history?minutes=${sinceMidnightMin()}`, 60_000);
export const useSystem = poller<SystemStatus>(() => "/system", 3000);

/** Istoricul pe minut: ultima oră (implicit) sau toată ziua. */
export function useHistory(day = false): Res<History> {
  const hour = useHistoryHour(!day);
  const all = useHistoryDay(day);
  return day ? all : hour;
}

/* ---------- calcule pe serii ---------- */
export function seriesOf(h: History | null, camera: string, zone: string | null) {
  return h?.cameras?.[camera]?.[zone ?? ""]?.points ?? null;
}

type Field = "density" | "est_wait_min" | "people" | "served_per_min";

/** Variația față de acum `min` minute: ultima valoare minus cea de atunci (null dacă lipsește una). */
export function deltaAgo(points: (CrowdPoint & QueuePoint)[] | null, field: Field, min: number): number | null {
  if (!points?.length) return null;
  let i = points.length - 1;
  while (i >= 0 && (points[i].n === 0 || points[i][field] == null)) i--;
  if (i < 0) return null;
  const j = i - min;
  if (j < 0) return null;
  // cel mai apropiat minut cu date, în jurul celui de acum `min` minute (±2)
  for (const k of [j, j - 1, j + 1, j - 2, j + 2]) {
    const p = points[k];
    if (p && p.n > 0 && p[field] != null) return (points[i][field] as number) - (p[field] as number);
  }
  return null;
}

export type Bars = { vals: (number | null)[]; starts: number[]; size: number };

/** Grupează minutele în bare de câte `size` minute (media valorilor din bară); ultimele `count` bare. */
export function bucketize(points: (CrowdPoint & QueuePoint)[] | null, field: Field, size: number, count: number): Bars | null {
  if (!points?.length) return null;
  const vals: (number | null)[] = [];
  const starts: number[] = [];
  const end = points.length;
  const first = Math.max(0, end - size * count);
  for (let s = first; s < end; s += size) {
    const chunk = points.slice(s, s + size).filter((p) => p.n > 0 && p[field] != null);
    vals.push(chunk.length ? chunk.reduce((a, p) => a + (p[field] as number), 0) / chunk.length : null);
    starts.push(points[s].t);
  }
  return vals.some((v) => v != null) ? { vals, starts, size } : null;
}

/** De la primul minut cu date (pentru „Azi”, când engine-ul a pornit mai târziu). */
export function trimEmptyStart<T extends { n: number }>(points: T[] | null) {
  if (!points) return null;
  const i = points.findIndex((p) => p.n > 0);
  return i < 0 ? [] : points.slice(i);
}

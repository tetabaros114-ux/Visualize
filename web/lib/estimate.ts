"use client";

import type { EngineEvent, ToiletsData } from "./engine";
import { useHistory, type History } from "./history";

/* Timpul estimat la cozile unde plecările nu se pot număra din clip (engine: `count_departures` false,
   `rate_source` "off", `est_wait_min` null). La food court (ridicarea comenzilor) regula de plecare nu
   trece verificarea (24 de plecări numărate față de 6 reale), așa că timpul se estimează din ritmul
   numărat de mână de Luca: 6 plecări în 201 s ≈ 1,8 comenzi pe minut (același număr ca
   `default_served_per_min` din config/zones/cam_queue_real.json). Timp = oamenii la coadă ÷ ritm;
   pentru că oamenii sunt „cel puțin X”, și timpul e „cel puțin”. Calculul e doar în web: engine-ul
   trimite mai departe „fără timp”. `rate_source` devine "default" (ritmul implicit, nu cel măsurat),
   iar ecranele scriu lângă el „estimat”. */

export const MANUAL_RATE_PER_MIN: Record<string, number> = { cam_queue_demo: 1.8, cam_queue_real: 1.8 };

/** Ritmul numărat de mână pentru o cameră, dacă există. */
export const manualRate = (cameraId: string) => MANUAL_RATE_PER_MIN[cameraId] ?? null;

/** Datele unei cozi, cu timpul estimat pus acolo unde engine-ul nu-l are. */
export function estimateQueue(cameraId: string, d: ToiletsData): ToiletsData {
  const rate = manualRate(cameraId);
  if (!rate || d.est_wait_min != null || d.rate_source !== "off") return d;
  return { ...d, est_wait_min: d.people / rate, served_per_min: rate, rate_source: "default" };
}

const latestCache = new WeakMap<Record<string, EngineEvent>, Record<string, EngineEvent>>();

/** Ultimele evenimente, cu timpul estimat pus pe cozile fără timp (același obiect la aceeași intrare). */
export function withEstimates(latest: Record<string, EngineEvent>): Record<string, EngineEvent> {
  const hit = latestCache.get(latest);
  if (hit) return hit;
  let out = latest;
  for (const [k, e] of Object.entries(latest)) {
    if (e.module !== "toilets" || e.type !== "metric" || !manualRate(e.camera_id)) continue;
    const d = estimateQueue(e.camera_id, e.data as ToiletsData);
    if (d === e.data) continue;
    if (out === latest) out = { ...latest };
    out[k] = { ...e, data: d } as EngineEvent;
  }
  latestCache.set(latest, out);
  return out;
}

const historyCache = new WeakMap<History, History>();

/** Istoricul pe minut, cu același calcul pe punctele cozilor fără timp (pentru grafice și variații). */
export function historyWithEstimates(h: History | null): History | null {
  if (!h) return h;
  const hit = historyCache.get(h);
  if (hit) return hit;
  let cameras = h.cameras;
  for (const [cam, zones] of Object.entries(h.cameras)) {
    const rate = manualRate(cam);
    if (!rate) continue;
    const z2: typeof zones = {};
    for (const [zone, s] of Object.entries(zones)) {
      z2[zone] =
        s.module !== "toilets"
          ? s
          : {
              ...s,
              points: s.points.map((p) =>
                p.est_wait_min != null || p.people == null || !p.n ? p : { ...p, est_wait_min: p.people / rate, served_per_min: rate },
              ),
            };
    }
    if (cameras === h.cameras) cameras = { ...h.cameras };
    cameras[cam] = z2;
  }
  const out = cameras === h.cameras ? h : { ...h, cameras };
  historyCache.set(h, out);
  return out;
}

/** useHistory, cu timpul estimat pe cozile fără timp. */
export function useHistoryEst(day = false) {
  const r = useHistory(day);
  return { ...r, data: historyWithEstimates(r.data) };
}

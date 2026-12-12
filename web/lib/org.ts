"use client";

import { useSyncExternalStore } from "react";
import { engineUrl, eventsOf, isFresh, useEngine, useNow, type CameraInfo, type CrowdData, type EngineEvent, type ToiletsData } from "./engine";
import { withEstimates } from "./estimate";
import { REPLAY, replayCameras } from "./replay";

/* Datele platformei organizatorului, toate din engine: lista camerelor (citită o singură dată la
   câteva secunde, pentru toate componentele), zonele urmărite (mulțime + cozi) și numele lor din
   cameras.json (`public_name`). Camerele primesc o etichetă scurtă „Cam N”: întâi cele care
   merg, apoi cele din demo oprite, fiecare grup în ordinea din cameras.json. */

type CamInfo = CameraInfo & { demo?: boolean; zones?: { id: string; type: string }[] };

/* ---------- lista camerelor, partajată ---------- */
let cams: CamInfo[] = [];
let camsLoaded = false;
const camListeners = new Set<() => void>();
let camTimer: ReturnType<typeof setInterval> | null = null;

async function loadCams() {
  try {
    const c = (REPLAY ? await replayCameras() : await fetch(engineUrl() + "/cameras", { cache: "no-store" }).then((r) => r.json())) as CamInfo[];
    cams = Array.isArray(c) ? c : [];
  } catch {
    cams = [];
  }
  camsLoaded = true;
  camListeners.forEach((l) => l());
}

function subscribeCams(l: () => void) {
  camListeners.add(l);
  if (!camTimer) {
    loadCams();
    camTimer = setInterval(loadCams, REPLAY ? 60_000 : 3000);
  }
  return () => {
    camListeners.delete(l);
    if (!camListeners.size && camTimer) {
      clearInterval(camTimer);
      camTimer = null;
    }
  };
}

const NONE: CamInfo[] = [];
export function useCams(): { cams: CamInfo[]; loaded: boolean } {
  const list = useSyncExternalStore(subscribeCams, () => cams, () => NONE);
  return { cams: list, loaded: camsLoaded };
}

/* ---------- zonele urmărite ---------- */
export type Level = "green" | "yellow" | "red";
export const LEVEL_WORD: Record<Level, string> = { green: "Liber", yellow: "Aglomerat", red: "Foarte aglomerat" };
export const WAIT_WORD: Record<Level, string> = { green: "Rapid", yellow: "Moderat", red: "Lung" };

export type Zone = {
  key: string;
  type: "crowd" | "queue";
  kind: string; // public_kind: crowd / toilets / food
  camera_id: string;
  zone_id: string | null;
  name: string;
  short: string; // numele scurt, pentru locurile înguste
  cam: string; // „Cam N”
  ts: number;
  fresh: boolean;
  /** cifra principală, gata de afișat („0,21”, „8”) */
  value: string;
  ge: boolean; // „≥” în fața cifrei (cel puțin)
  unit: string;
  level: Level | null;
  levelWord: string | null;
  /** pentru sortări */
  num: number;
  crowd?: CrowdData;
  queue?: ToiletsData;
};

export function formatDensity(d: number) {
  return d.toLocaleString("ro-RO", d < 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
export const fmt1 = (n: number) => n.toLocaleString("ro-RO", { maximumFractionDigits: 1 });

export function waitLevel(min: number): Level {
  return min <= 5 ? "green" : min <= 10 ? "yellow" : "red";
}

/** Camerele arătate: întâi cele care merg, apoi cele din demo oprite (ordinea din cameras.json). */
export const shownOf = (list: CamInfo[]) => [...list.filter((c) => c.running), ...list.filter((c) => !c.running && c.demo)];

export function camLabelOf(list: CamInfo[], id: string) {
  const i = shownOf(list).findIndex((c) => c.id === id);
  return i >= 0 ? `Cam ${i + 1}` : id;
}

export function nameOf(list: CamInfo[], id: string) {
  const c = list.find((x) => x.id === id);
  return c?.public_name || c?.name || id;
}

/** Numele scurt (până la prima virgulă): „Toalete · Zona B, lângă scena mare” → „Toalete · Zona B”. */
export const shortName = (name: string) => name.split(",")[0].trim();

export function zonesFrom(latest: Record<string, EngineEvent>, list: CamInfo[], now: number): Zone[] {
  const out: Zone[] = [];
  for (const e of eventsOf<CrowdData>(latest, "crowd")) {
    const d = e.data;
    if (d.density == null) continue;
    const c = list.find((x) => x.id === e.camera_id);
    out.push({
      key: `crowd|${e.camera_id}|${e.zone_id ?? ""}`,
      type: "crowd",
      kind: c?.public_kind || "crowd",
      camera_id: e.camera_id,
      zone_id: e.zone_id,
      name: nameOf(list, e.camera_id),
      short: shortName(nameOf(list, e.camera_id)),
      cam: camLabelOf(list, e.camera_id),
      ts: e.ts,
      fresh: isFresh(e.ts, now),
      value: formatDensity(d.density),
      ge: d.at_least !== false,
      unit: "oameni/m²",
      level: d.level,
      levelWord: d.level ? LEVEL_WORD[d.level] : null,
      num: d.density,
      crowd: d,
    });
  }
  for (const e of eventsOf<ToiletsData>(latest, "toilets")) {
    const d = e.data;
    const c = list.find((x) => x.id === e.camera_id);
    const est = d.est_wait_min;
    const lvl = est != null ? waitLevel(est) : null;
    out.push({
      key: `toilets|${e.camera_id}|${e.zone_id ?? ""}`,
      type: "queue",
      kind: c?.public_kind || "toilets",
      camera_id: e.camera_id,
      zone_id: e.zone_id,
      name: nameOf(list, e.camera_id),
      short: shortName(nameOf(list, e.camera_id)),
      cam: camLabelOf(list, e.camera_id),
      ts: e.ts,
      fresh: isFresh(e.ts, now),
      value: est != null ? String(Math.round(est)) : String(d.people),
      ge: !!d.at_least, // „cel puțin X oameni” → și timpul estimat din ei e „cel puțin”
      unit: est != null ? "min" : d.people === 1 ? "om la coadă" : "oameni la coadă",
      level: lvl,
      levelWord: lvl ? WAIT_WORD[lvl] : null,
      num: est ?? -1,
      queue: d,
    });
  }
  return out;
}

/** Totul de care au nevoie ecranele: conexiunea, camerele, zonele, momentul ultimei date. */
export function useOrg(tick = 1000) {
  const { connected, latest: raw } = useEngine();
  const latest = withEstimates(raw); // timpul estimat și la cozile unde engine-ul nu-l are (lib/estimate.ts)
  const { cams: list, loaded } = useCams();
  const now = useNow(tick);
  const zones = zonesFrom(latest, list, now);
  const metrics = Object.values(latest).filter((e) => e.type !== "alert");
  const lastTs = metrics.reduce((m, e) => Math.max(m, e.ts), 0);
  const shown = shownOf(list);
  return {
    connected,
    latest,
    cams: list,
    camsLoaded: loaded,
    shownCams: shown,
    running: shown.filter((c) => c.running),
    zones,
    now,
    lastTs,
    camLabel: (id: string) => camLabelOf(list, id),
    nameOf: (id: string) => nameOf(list, id),
  };
}

/** Starea fiecărei camere (evenimentele `camera`): oameni în cadru, cadre/s, blur. */
export type CamStatus = { people: number; proc_fps: number; pos_s: number; blur_on?: boolean; blur_available?: boolean };
export const camStatus = (latest: Record<string, EngineEvent>, id: string) => latest[`camera|${id}|`]?.data as CamStatus | undefined;

/** Atributele animației de intrare (blocurile apar unul după altul, la 55 ms). */
export const anim = (i: number) => ({ "data-anim": "", style: { "--dl": `${i * 55}ms` } as React.CSSProperties });

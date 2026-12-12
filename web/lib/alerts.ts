"use client";

import { useEffect, useSyncExternalStore } from "react";
import { engineUrl, type EngineEvent } from "./engine";
import { REPLAY, replayGet, replayPost } from "./replay";

/* Alertele organizatorului, din engine (engine/alerts.py, design/flo_v3/DATE_ENGINE.md):
   - GET  /alerts               alertele de azi, cu starea și istoricul stărilor;
   - POST /alerts/{id}/status   Văzut / Echipă trimisă / Rezolvat / Alarmă falsă (butoanele);
   - pe /ws, fiecare alertă nouă sau schimbată vine ca `type: "alert"`, `module: "alerts"`.
   Starea e a engine-ului, deci e aceeași pe toate ecranele. Lista se citește o dată la câteva
   secunde (și la fiecare alertă de pe WebSocket). Dacă engine-ul nu are încă /alerts, lista e goală
   și `available` e false. Capturile nu vin aici: doar `snapshot_id` (vezi /ops/capture). */

export type Severity = "critical" | "warning" | "info";
export type AlertStatus = "new" | "seen" | "team_sent" | "resolved" | "false_alarm";
export type AlertStep = { status: AlertStatus; ts: number; label?: string; by?: string };
export type Alert = {
  id: string;
  severity: Severity;
  severity_label?: string;
  kind: string;
  kind_label?: string;
  module?: string;
  camera_id: string;
  camera_name?: string;
  zone_id: string | null;
  track_id?: number | string | null;
  ts: number;
  last_ts: number;
  ended_ts: number | null;
  ongoing: boolean;
  duration_s: number;
  status: AlertStatus;
  status_label?: string;
  closed: boolean;
  history: AlertStep[];
  confidence: number | null;
  snapshot_id: string | null;
  events?: number;
  data: Record<string, unknown>;
};

export const SEV_WORD: Record<Severity, string> = { critical: "Critic", warning: "Atenție", info: "Info" };
export const SEV_DOT: Record<Severity, "red" | "yellow" | "grey"> = { critical: "red", warning: "yellow", info: "grey" };
export const STATUS_WORD: Record<AlertStatus, string> = {
  new: "Nouă",
  seen: "Văzut",
  team_sent: "Echipă trimisă",
  resolved: "Rezolvat",
  false_alarm: "Alarmă falsă",
};
/** Următorul pas al unei alerte deschise (butonul din card). */
export const NEXT: Partial<Record<AlertStatus, AlertStatus>> = { new: "seen", seen: "team_sent", team_sent: "resolved" };
export const isActive = (a: Alert) => !a.closed;

const KIND_WORD: Record<string, string> = {
  fall: "Cădere",
  restricted: "Zonă interzisă",
  crowd: "Densitate periculoasă",
  agitation: "Agitație",
  camera_down: "Cameră oprită",
};
export const kindWord = (a: Alert) => a.kind_label || KIND_WORD[a.kind] || a.kind;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Cât durează situația: durata din engine, care crește live cât timp alerta e în desfășurare. */
export function durationNow(a: Alert, nowMs: number) {
  const extra = a.ongoing && nowMs ? Math.max(0, Math.min(nowMs / 1000 - a.last_ts, 10)) : 0;
  return Math.round(a.duration_s + extra);
}

/** Fraza de sub titlu: ce s-a întâmplat, într-o propoziție (doar din datele alertei). */
export function alertText(a: Alert, nowMs: number) {
  const dur = durationNow(a, nowMs);
  if (a.kind === "fall") return `O persoană e întinsă și nemișcată de ${dur} s.`;
  if (a.kind === "restricted") return `O persoană stă în zona interzisă de ${dur} s.`;
  if (a.kind === "crowd" || a.kind === "agitation") {
    const d = num(a.data.density);
    const dens = d != null ? `Cel puțin ${d.toLocaleString("ro-RO", { maximumFractionDigits: 1 })} oameni/m²` : "";
    if (a.data.agitated || a.kind === "agitation") return dens ? `${dens} și mișcare agitată.` : "Mișcare agitată în mulțime.";
    return dens ? `${dens}.` : "";
  }
  if (a.kind === "camera_down") return "Camera nu mai trimite imagini.";
  return "";
}

/** Pragul regulii, dacă engine-ul îl trimite în `data`. */
export const thresholdOf = (a: Alert) => num(a.data.threshold_s) ?? num(a.data.fall_seconds) ?? num(a.data.restricted_seconds);

/* ---------- magazinul ---------- */
type Store = { available: boolean; loaded: boolean; alerts: Alert[] };
let store: Store = { available: false, loaded: false, alerts: [] };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
const POLL_MS = 4000;

const emit = () => listeners.forEach((l) => l());
const sortNewest = (list: Alert[]) => [...list].sort((a, b) => b.ts - a.ts);

function upsert(a: Alert) {
  const i = store.alerts.findIndex((x) => x.id === a.id);
  const alerts = i < 0 ? sortNewest([a, ...store.alerts]) : store.alerts.map((x, k) => (k === i ? a : x));
  store = { ...store, alerts };
  emit();
}

let skipUntil = 0; // după o eroare (engine fără /alerts), reîncercăm mai rar
async function load(force = false) {
  if (!force && Date.now() < skipUntil) return;
  try {
    let body: { alerts: Alert[] };
    if (REPLAY) body = await replayGet<{ alerts: Alert[] }>("/alerts");
    else {
      const r = await fetch(engineUrl() + "/alerts", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      body = (await r.json()) as { alerts: Alert[] };
    }
    store = { available: true, loaded: true, alerts: sortNewest(body.alerts ?? []) };
  } catch {
    // engine-ul încă fără /alerts (sau oprit): lista rămâne cum era
    skipUntil = Date.now() + 30_000;
    store = { ...store, loaded: true, available: store.available && store.alerts.length > 0 };
  }
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!timer) {
    load();
    timer = setInterval(load, POLL_MS);
  }
  return () => {
    listeners.delete(l);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const SERVER: Store = { available: false, loaded: false, alerts: [] };
export function useAlertStore(): Store {
  return useSyncExternalStore(subscribe, () => store, () => SERVER);
}
export const useAlerts = () => useAlertStore().alerts;

/** Schimbă starea unei alerte în engine (pentru toate ecranele). Pe ecran se vede imediat. */
export async function setAlertStatus(id: string, status: AlertStatus) {
  const a = store.alerts.find((x) => x.id === id);
  if (a && a.status !== status) {
    const closed = status === "resolved" || status === "false_alarm";
    upsert({ ...a, status, closed, history: [...a.history, { status, ts: Date.now() / 1000 }] });
  }
  try {
    if (REPLAY) {
      upsert(await replayPost<Alert>(`/alerts/${encodeURIComponent(id)}/status`, { status, by: "Organizator" }));
      return;
    }
    const r = await fetch(`${engineUrl()}/alerts/${encodeURIComponent(id)}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, by: "Organizator" }),
    });
    if (r.ok) upsert((await r.json()) as Alert);
    else load(true);
  } catch {
    load(true);
  }
}

/* Un sunet scurt, discret, la alertele noi (doar dacă e pornit din bara de sus). */
function beep(sev: Severity) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    (sev === "critical" ? [880, 660] : [660]).forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.17);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    /* fără sunet */
  }
}

const heard = new Set<string>();
/** Montat o singură dată (în cadrul platformei): alertele de pe WebSocket intră imediat în listă;
 *  cele noi sună, dacă sunetul e pornit. */
export function useAlertFeed(latest: Record<string, EngineEvent>, sound: boolean) {
  useEffect(() => {
    for (const e of Object.values(latest)) {
      if (e.type !== "alert" || e.module !== "alerts") continue;
      const a = e.data as unknown as Alert;
      if (!a?.id) continue;
      const known = store.alerts.find((x) => x.id === a.id);
      if (!known || known.last_ts < a.last_ts || known.history.length !== a.history.length) upsert(a);
      if (!known && !heard.has(a.id) && a.status === "new") {
        heard.add(a.id);
        if (sound && a.severity !== "info") beep(a.severity);
      }
    }
  }, [latest, sound]);
}

/* ---------- timp ---------- */
export function ago(ts: number, nowMs: number) {
  const s = Math.max(0, Math.round((nowMs || Date.now()) / 1000 - ts));
  if (s < 60) return `acum ${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `acum ${m} min`;
  return `acum ${Math.floor(m / 60)} h`;
}
export const hhmm = (ts: number) => new Date(ts * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
export const hhmmss = (ts: number) => new Date(ts * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const closedAt = (a: Alert) => a.history.findLast((s) => s.status === "resolved" || s.status === "false_alarm")?.ts;
export function formatDuration(s: number) {
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

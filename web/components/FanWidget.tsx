"use client";

import { useState } from "react";
import LevelPill, { CROWD_LEVELS, NO_DATA, TONE_ICON, type Level } from "@/components/LevelPill";
import LiveDot from "@/components/LiveDot";
import { EASE } from "@/components/vz";
import {
  eventsOf,
  isFresh,
  useCameras,
  useEngine,
  useNow,
  type CameraInfo,
  type CrowdData,
  type ToiletsData,
} from "@/lib/engine";

/* Widget-ul pentru fani (specificația 4), întunecat, în două vederi:
   - `card` (4.1): cardul de pe ecranul principal al aplicației festivalului; tot cardul se apasă
     și deschide ecranul întreg (`onOpen`);
   - `full` (4.2): tab-urile „Cozi” / „Aglomerație”, cozile de la cea mai rapidă.
   Fanul vede doar cifre și cuvinte, fără imagini; la aglomerație doar cuvântul și culoarea (fără
   oameni/m²). Accentul vine de la festival (`--w-accent`), ca widget-ul să pară parte din aplicația lui.
   Fundalul e transparent: îl dă aplicația gazdă. */

/* Pragurile de afișare pentru fan (minute de așteptare). */
const WAIT_OK_MIN = 5;
const WAIT_LONG_MIN = 10;

/* Accentul festivalului, din --w-accent: text mai deschis (contrast pe închis), fond slab, inel. */
const ACC_TEXT = "text-[color-mix(in_oklab,var(--w-accent)_55%,white)]";
const ACC_SOFT = "bg-[color-mix(in_oklab,var(--w-accent)_22%,transparent)]";
const ACC_RING = "ring-[color-mix(in_oklab,var(--w-accent)_85%,transparent)]";

const SURFACE = "rounded-[20px] bg-white/[0.06] ring-1 ring-inset ring-white/[0.08]";

function waitLevel(min: number | null): Level | null {
  if (min == null) return null;
  if (min <= WAIT_OK_MIN) return { label: "Rapid", tone: "good" };
  if (min <= WAIT_LONG_MIN) return { label: "Moderat", tone: "warning" };
  return { label: "Lung", tone: "critical" };
}

/** Minutele de așteptare, despărțite în cifră și unitate (unitatea se scrie mai mic). */
function waitParts(min: number | null): { value: string; unit: string } {
  if (min == null) return { value: "–", unit: "" };
  if (min < 1) return { value: "<1", unit: "min" };
  return { value: String(Math.round(min)), unit: "min" };
}

const peopleWord = (n: number) => (n === 1 ? "om" : "oameni");

/** „Toalete · Zona A, lângă intrare” → numele „Toalete · Zona A” și reperul „lângă intrare”. */
function nameOf(cams: CameraInfo[], id: string) {
  const c = cams.find((x) => x.id === id);
  const full = c?.public_name || c?.name || id;
  const i = full.indexOf(", ");
  return { name: i > 0 ? full.slice(0, i) : full, landmark: i > 0 ? full.slice(i + 2) : null, kind: c?.public_kind };
}

const SEVERITY = { red: 3, yellow: 2, green: 1 } as const;

/** Datele widget-ului: cozile (cele cu timp, de la cea mai rapidă; apoi fără timp; la final cele
 *  fără date recente) și zonele de mulțime (cea mai aglomerată prima). */
function useWidgetData() {
  const { connected, latest } = useEngine();
  const cameras = useCameras(5000);
  const now = useNow(1000);

  const queues = eventsOf<ToiletsData>(latest, "toilets")
    .map((e) => ({ ...e, ...nameOf(cameras, e.camera_id), fresh: isFresh(e.ts, now) }))
    .sort((a, b) => {
      const rank = (q: typeof a) => (!q.fresh ? 2 : q.data.est_wait_min == null ? 1 : 0);
      return rank(a) - rank(b) || (a.data.est_wait_min ?? a.data.people) - (b.data.est_wait_min ?? b.data.people);
    });
  // „Cel mai rapid” doar între cozi de același fel (toalete cu toalete) și doar dacă sunt cel puțin două cu timp
  const isFastest = (q: (typeof queues)[number]) => {
    const same = queues.filter((o) => o.kind === q.kind && o.fresh && o.data.est_wait_min != null);
    return same.length > 1 && same[0].camera_id === q.camera_id && same[0].zone_id === q.zone_id;
  };
  const crowds = eventsOf<CrowdData>(latest, "crowd")
    .map((e) => ({ ...e, ...nameOf(cameras, e.camera_id), fresh: isFresh(e.ts, now) }))
    .sort((a, b) => Number(b.fresh) - Number(a.fresh) || (b.data.level ? SEVERITY[b.data.level] : 0) - (a.data.level ? SEVERITY[a.data.level] : 0));

  const lastTs = Math.max(0, ...queues.map((q) => q.ts), ...crowds.map((c) => c.ts));
  const ago = now && lastTs ? Math.max(0, Math.round(now / 1000 - lastTs)) : null;
  const loading = !connected && queues.length === 0 && crowds.length === 0;
  const live = connected && ago != null && ago <= 15;
  return { connected, queues, crowds, isFastest, ago, loading, live };
}

function updatedText(ago: number | null) {
  if (ago == null) return "Se actualizează live";
  if (ago <= 2) return "Actualizat chiar acum";
  if (ago < 60) return `Actualizat acum ${ago} s`;
  return `Ultima actualizare acum ${Math.round(ago / 60)} min`;
}

function LiveBadge({ live }: { live: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] text-polar/80">
      <LiveDot live={live} />
      {live ? "LIVE" : "DATE VECHI"}
    </span>
  );
}

function KindIcon({ kind, size = "size-11" }: { kind?: string | null; size?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-2xl text-[13px] font-bold ${ACC_SOFT} ${ACC_TEXT} ${size}`} aria-hidden>
      {kind === "food" ? (
        <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 11h16a8 8 0 0 1-16 0zM8 7c0-1.5 1-2 1-3.5M12 7c0-1.5 1-2 1-3.5M16 7c0-1.5 1-2 1-3.5" />
        </svg>
      ) : kind === "crowd" ? (
        <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="8" cy="8" r="2.5" />
          <circle cx="16" cy="8" r="2.5" />
          <path d="M3.5 18c.5-2.8 2.2-4.5 4.5-4.5s4 1.7 4.5 4.5M11.5 18c.5-2.8 2.2-4.5 4.5-4.5s4 1.7 4.5 4.5" />
        </svg>
      ) : (
        "WC"
      )}
    </span>
  );
}

/** Bara cu 3 trepte a aglomerației (liber / aglomerat / foarte aglomerat), în culoarea nivelului. */
function LevelBar({ level }: { level: CrowdData["level"] | null }) {
  const n = level ? SEVERITY[level] : 0;
  const fill = level === "red" ? "bg-critical" : level === "yellow" ? "bg-warning" : "bg-good";
  return (
    <div aria-hidden className="grid grid-cols-3 gap-1">
      {[1, 2, 3].map((i) => (
        <span key={i} className={`h-1.5 rounded-full transition-colors duration-500 ${i <= n ? fill : "bg-white/10"}`} />
      ))}
    </div>
  );
}

function OfflineNote() {
  return (
    <p role="status" className="flex items-center gap-2 rounded-2xl bg-warning px-4 py-3 text-sm font-medium text-graphite">
      <svg viewBox="0 0 16 16" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
        <path d={TONE_ICON.warning} />
      </svg>
      Fără conexiune. Cifrele pot fi vechi.
    </p>
  );
}

/* ---------- 4.1 Cardul ---------- */

function FanCard({ onOpen }: { onOpen: () => void }) {
  const { connected, queues, crowds, ago, loading, live } = useWidgetData();
  const fastest = queues.find((q) => q.fresh && q.kind === "toilets" && q.data.est_wait_min != null) ?? queues.find((q) => q.fresh);
  const zone = crowds.find((c) => c.fresh);
  const wait = fastest ? waitParts(fastest.data.est_wait_min) : null;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Acum la festival: deschide cozile și aglomerația"
      className={`group block w-full p-4 text-left transition-[scale,background-color] duration-[180ms] ${EASE} hover:bg-white/[0.08] active:scale-[0.98] active:duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)] ${SURFACE}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold">Acum la festival</h2>
        <LiveBadge live={live || loading} />
      </div>

      {loading ? (
        <div className="mt-3 space-y-2">
          <div className="h-14 animate-pulse rounded-2xl bg-white/[0.05]" />
          <div className="h-14 animate-pulse rounded-2xl bg-white/[0.05]" />
        </div>
      ) : (
        <div className="mt-3 divide-y divide-white/[0.07]">
          {/* rândul Cozi: cea mai rapidă coadă la toalete */}
          <div className="flex items-center gap-3 pb-3">
            <KindIcon kind={fastest?.kind} size="size-10" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-polar/55">{fastest?.data.est_wait_min != null && fastest.kind === "toilets" ? "Cea mai rapidă coadă" : "Coada"}</p>
              <p className="truncate font-medium">{fastest ? fastest.name : "Nicio coadă urmărită acum"}</p>
            </div>
            {fastest &&
              (fastest.data.est_wait_min != null ? (
                <p className="shrink-0 text-right">
                  <span className="text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums">{wait?.value}</span>
                  <span className="ml-1 text-sm text-polar/55">{wait?.unit}</span>
                </p>
              ) : (
                <p className="shrink-0 text-right text-sm text-polar/70">
                  <span className="text-[22px] font-bold tabular-nums text-polar">{fastest.data.people}</span> {peopleWord(fastest.data.people)}
                </p>
              ))}
          </div>
          {/* rândul Aglomerație: zona principală și nivelul ei */}
          <div className="flex items-center gap-3 pt-3">
            <KindIcon kind="crowd" size="size-10" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-polar/55">Aglomerație</p>
              <p className="truncate font-medium">{zone ? zone.name : "Fără date"}</p>
            </div>
            <LevelPill level={zone?.data.level ? CROWD_LEVELS[zone.data.level] : NO_DATA} />
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between text-xs">
        <span className="text-polar/55" aria-live="polite">
          {connected ? updatedText(ago) : "Fără conexiune"}
        </span>
        <span className={`inline-flex items-center gap-1 text-[13px] font-semibold ${ACC_TEXT}`}>
          Vezi tot
          <svg viewBox="0 0 24 24" className={`size-4 transition-transform duration-300 ${EASE} group-hover:translate-x-[3px]`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </span>
      </div>
    </button>
  );
}

/* ---------- 4.2 Ecranul întreg ---------- */

type Tab = "queues" | "crowd";

function FanFull() {
  const { connected, queues, crowds, isFastest, ago, loading, live } = useWidgetData();
  const [tab, setTab] = useState<Tab>("queues");
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "queues", label: "Cozi", count: queues.length },
    { id: "crowd", label: "Aglomerație", count: crowds.length },
  ];

  return (
    <div className="flex flex-col gap-4">
      {!connected && !loading && <OfflineNote />}

      <div className="flex items-center justify-between gap-3">
        <div role="tablist" aria-label="Ce vezi" className="flex flex-1 rounded-full bg-white/[0.06] p-1">
          {tabs.map((t) => {
            const on = t.id === tab;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={on}
                aria-controls={`panou-${t.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                    const next = t.id === "queues" ? "crowd" : "queues";
                    setTab(next);
                    document.getElementById(`tab-${next}`)?.focus();
                  }
                }}
                className={`flex-1 rounded-full px-3 py-2 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--w-accent)] ${
                  on ? "bg-polar text-graphite shadow-[0_1px_2px_rgba(0,0,0,0.3)]" : "text-polar/70 hover:text-polar"
                }`}
              >
                {t.label}
                {t.count > 0 && <span className={`ml-1.5 tabular-nums ${on ? "text-graphite/50" : "text-polar/40"}`}>{t.count}</span>}
              </button>
            );
          })}
        </div>
        <LiveBadge live={live || loading} />
      </div>

      {loading ? (
        [0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-[20px] bg-white/[0.05]" />)
      ) : tab === "queues" ? (
        <section id="panou-queues" role="tabpanel" aria-labelledby="tab-queues" className="flex flex-col gap-3">
          {queues.length === 0 ? (
            <p className={`px-5 py-8 text-center text-polar/60 ${SURFACE}`}>Nicio coadă urmărită acum.</p>
          ) : (
            queues.map((q) => {
              const best = isFastest(q);
              const wait = waitParts(q.data.est_wait_min);
              const lvl = q.fresh ? waitLevel(q.data.est_wait_min) : NO_DATA;
              const noTime = q.fresh && q.data.rate_source === "off";
              return (
                <article
                  key={`${q.camera_id}|${q.zone_id}`}
                  className={`p-4 ${SURFACE} ${best ? `ring-2 ${ACC_RING}` : ""} ${q.fresh ? "" : "opacity-60"}`}
                >
                  <div className="flex items-start gap-3">
                    <KindIcon kind={q.kind} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="font-semibold leading-snug">{q.name}</h3>
                        {best && (
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${ACC_SOFT} ${ACC_TEXT}`}>Cel mai rapid</span>
                        )}
                      </div>
                      {q.landmark && <p className="text-[13px] text-polar/55">{q.landmark}</p>}
                    </div>
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    {noTime ? (
                      /* coadă fără timp estimat (ritmul nu se poate măsura): doar câți oameni așteaptă */
                      <p>
                        {q.data.at_least && <span className="block text-[13px] text-polar/55">cel puțin</span>}
                        <span className="text-[40px] font-bold leading-none tracking-[-0.025em] tabular-nums">{q.data.people}</span>
                        <span className="ml-1.5 text-sm text-polar/60">{peopleWord(q.data.people)} așteaptă</span>
                      </p>
                    ) : (
                      <div>
                        <p>
                          <span className="text-[40px] font-bold leading-none tracking-[-0.025em] tabular-nums">{q.fresh ? wait.value : "–"}</span>
                          {q.fresh && wait.unit && <span className="ml-1 text-base text-polar/55">{wait.unit}</span>}
                        </p>
                        {q.fresh && (
                          <p className="mt-1 text-[13px] text-polar/55">
                            {`${q.data.at_least ? "cel puțin " : ""}${q.data.people} ${peopleWord(q.data.people)} la coadă`}
                          </p>
                        )}
                      </div>
                    )}
                    {lvl && <LevelPill level={lvl} />}
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : (
        <section id="panou-crowd" role="tabpanel" aria-labelledby="tab-crowd" className="flex flex-col gap-3">
          {crowds.length === 0 ? (
            <p className={`px-5 py-8 text-center text-polar/60 ${SURFACE}`}>Încă nu avem date de aglomerație.</p>
          ) : (
            crowds.map((c) => {
              const level = c.fresh && c.data.level ? c.data.level : null;
              return (
                <article key={`${c.camera_id}|${c.zone_id}`} className={`p-4 ${SURFACE} ${c.fresh ? "" : "opacity-60"}`}>
                  <div className="flex items-center gap-3">
                    <KindIcon kind="crowd" />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-semibold">{c.name}</h3>
                      {c.landmark && <p className="text-[13px] text-polar/55">{c.landmark}</p>}
                    </div>
                    <LevelPill level={level ? CROWD_LEVELS[level] : NO_DATA} />
                  </div>
                  <div className="mt-4">
                    <LevelBar level={level} />
                    <div className="mt-1.5 flex justify-between text-[11px] text-polar/45">
                      <span>Liber</span>
                      <span>Aglomerat</span>
                      <span>Foarte aglomerat</span>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}

      <footer className="flex flex-col items-center gap-1 pt-1 text-xs text-polar/50">
        <span aria-live="polite">{connected ? updatedText(ago) : "Fără conexiune"}</span>
        <span className="inline-flex items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/icon-white.svg" alt="" className="size-3 opacity-70" />
          Date live: VISUALIZE · doar cifre, fără imagini
        </span>
      </footer>
    </div>
  );
}

/** Widget-ul: `view` = „card” (4.1) sau „full” (4.2). `accent` = culoarea festivalului (hex, fără #).
 *  `onOpen` = ce se întâmplă la apăsarea cardului (în aplicația gazdă: deschide ecranul întreg). */
export default function FanWidget({
  view = "full",
  accent = "0e84f2",
  onOpen,
}: {
  view?: "card" | "full";
  accent?: string;
  onOpen?: () => void;
}) {
  return (
    <div className="w-full font-sans text-polar" style={{ "--w-accent": `#${accent}` } as React.CSSProperties}>
      {view === "card" ? <FanCard onOpen={onOpen ?? (() => {})} /> : <FanFull />}
    </div>
  );
}

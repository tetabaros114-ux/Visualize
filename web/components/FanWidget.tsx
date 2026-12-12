"use client";

import { useState } from "react";
import { ArrowRight, Timer, Toilet, Users, Utensils, WifiOff } from "@/components/icons";
import { CROWD_LEVELS, NO_DATA, type Level } from "@/components/LevelPill";
import { LABEL, segItem, SEG_D } from "@/components/styles";
import { AnimatedNumber, EmptyState, LiveBadge, Skeleton, StatusPill } from "@/components/ui";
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
import { withEstimates } from "@/lib/estimate";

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

/* Accentul festivalului (--w-accent, implicit Electric Blue): doar pentru acțiune („Vezi tot”) și focus;
   ca text pe graphite e luminat puțin, pentru contrast. Evidențierea („Cel mai rapid”) e Arctic Blue. */
const ACC_TEXT = "text-[color-mix(in_oklab,var(--w-accent)_70%,white)]";

/* Suprafețele sunt opace (#232326): aplicația gazdă poate avea textură dedesubt. */
const SURFACE = "rounded-2xl border border-hair-d bg-surface";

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
  const { connected, latest: raw } = useEngine();
  const latest = withEstimates(raw); // timpul estimat și la food court (lib/estimate.ts)
  const cameras = useCameras(5000);
  const now = useNow(1000);

  const queues = eventsOf<ToiletsData>(latest, "toilets")
    .map((e) => ({ ...e, ...nameOf(cameras, e.camera_id), fresh: isFresh(e.ts, now) }))
    .sort((a, b) => {
      const rank = (q: typeof a) => (!q.fresh ? 2 : q.data.est_wait_min == null ? 1 : 0);
      return rank(a) - rank(b) || (a.data.est_wait_min ?? a.data.people) - (b.data.est_wait_min ?? b.data.people);
    });
  // „Cel mai rapid” doar între cozi de același fel (toalete cu toalete) și doar dacă sunt cel puțin două cu timp
  const sameKind = (q: (typeof queues)[number]) => queues.filter((o) => o.kind === q.kind && o.fresh && o.data.est_wait_min != null);
  const isFastest = (q: (typeof queues)[number]) => {
    const same = sameKind(q);
    return same.length > 1 && same[0].camera_id === q.camera_id && same[0].zone_id === q.zone_id;
  };
  // Cât economisește fanul la cea mai rapidă coadă: diferența dintre minutele ei și ale următoarei de același
  // fel, ambele din engine și rotunjite ca pe ecran (fanul vede „2 min” și „6 min” → „~4 min”). Nu apare sub
  // un minut și nici când timpul celei rapide e doar un minim („cel puțin”).
  const savingAt = (q: (typeof queues)[number]) => {
    if (!isFastest(q) || q.data.at_least) return null;
    const [a, b] = sameKind(q);
    const min = Math.round(b.data.est_wait_min!) - Math.round(a.data.est_wait_min!);
    return min >= 1 ? { min, where: q.name.split(" · ").pop() ?? q.name } : null;
  };
  const crowds = eventsOf<CrowdData>(latest, "crowd")
    .map((e) => ({ ...e, ...nameOf(cameras, e.camera_id), fresh: isFresh(e.ts, now) }))
    .sort((a, b) => Number(b.fresh) - Number(a.fresh) || (b.data.level ? SEVERITY[b.data.level] : 0) - (a.data.level ? SEVERITY[a.data.level] : 0));

  const lastTs = Math.max(0, ...queues.map((q) => q.ts), ...crowds.map((c) => c.ts));
  const ago = now && lastTs ? Math.max(0, Math.round(now / 1000 - lastTs)) : null;
  const loading = !connected && queues.length === 0 && crowds.length === 0;
  const live = connected && ago != null && ago <= 15;
  return { connected, queues, crowds, isFastest, savingAt, ago, loading, live };
}

/** „Economisești ~X min la Zona A” (Arctic Blue, ca „Cel mai rapid”). */
function Saving({ s }: { s: { min: number; where: string } | null }) {
  if (!s) return null;
  return (
    <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-arctic/15 px-3 py-1 text-14 font-semibold text-arctic">
      <Timer size={14} strokeWidth={2} aria-hidden />
      Economisești ~{s.min} min la {s.where}
    </p>
  );
}

function updatedText(ago: number | null) {
  if (ago == null) return "Se actualizează live";
  if (ago <= 2) return "Actualizat chiar acum";
  if (ago < 60) return `Actualizat acum ${ago} s`;
  return `Ultima actualizare acum ${Math.round(ago / 60)} min`;
}

/* ---------- piese ---------- */

function KindIcon({ kind }: { kind?: string | null }) {
  const I = kind === "food" ? Utensils : kind === "crowd" ? Users : Toilet;
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-arctic" aria-hidden>
      <I size={20} />
    </span>
  );
}

/** Bara cu 3 trepte a aglomerației (liber / aglomerat / foarte aglomerat), în culoarea nivelului. */
function LevelBar({ level }: { level: CrowdData["level"] | null }) {
  const n = level ? SEVERITY[level] : 0;
  const fill = level === "red" ? "bg-st-red" : level === "yellow" ? "bg-st-yellow" : "bg-st-green";
  return (
    <div aria-hidden className="grid grid-cols-3 gap-1">
      {[1, 2, 3].map((i) => (
        <span key={i} className={`h-1.5 rounded-full transition-colors duration-300 ease-out ${i <= n ? fill : "bg-white/[0.08]"}`} />
      ))}
    </div>
  );
}

function OfflineNote() {
  return (
    <p role="status" className="flex items-center gap-3 rounded-2xl border border-hair-d bg-surface-2 px-4 py-3 text-14 font-semibold text-polar">
      <span className="sq yellow" aria-hidden>
        <WifiOff size={16} strokeWidth={2} />
      </span>
      Fără conexiune. Cifrele pot fi vechi.
    </p>
  );
}

function Minutes({ min, size = "text-56" }: { min: number | null; size?: string }) {
  const w = waitParts(min);
  return (
    <p className="flex items-baseline gap-1">
      {min != null && min >= 1 ? (
        <AnimatedNumber value={Math.round(min)} className={`${size} font-semibold tracking-[-0.02em]`} />
      ) : (
        <span className={`${size} font-semibold tracking-[-0.02em] tabular-nums`}>{w.value}</span>
      )}
      {w.unit && <span className="text-20 text-fg-2">{w.unit}</span>}
    </p>
  );
}

/* ---------- 4.1 Cardul ---------- */

function FanCard({ onOpen }: { onOpen: () => void }) {
  const { connected, queues, crowds, savingAt, ago, loading, live } = useWidgetData();
  const fastest = queues.find((q) => q.fresh && q.kind === "toilets" && q.data.est_wait_min != null) ?? queues.find((q) => q.fresh);
  const zone = crowds.find((c) => c.fresh);
  const lvl = fastest ? waitLevel(fastest.data.est_wait_min) : null;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Acum la festival: deschide cozile și aglomerația"
      className={`group block w-full p-4 text-left transition-[border-color,scale] duration-200 ease-out hover:border-white/[0.16] active:scale-[0.98] active:duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)] ${SURFACE}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className={`${LABEL} text-fg-2`}>Acum la festival</h2>
        <LiveBadge dark live={live || loading} label={live || loading ? "Live" : "Date vechi"} />
      </div>

      {loading ? (
        <div className="mt-4 space-y-3">
          <Skeleton dark className="h-10 w-2/3" />
          <Skeleton dark className="h-14 w-1/3" />
          <Skeleton dark className="h-10 w-full" />
        </div>
      ) : (
        <>
          {/* cea mai rapidă coadă la toalete */}
          <div className="mt-4 flex items-center gap-3">
            <KindIcon kind={fastest?.kind} />
            <div className="min-w-0 flex-1">
              <p className="text-12 text-fg-2">{fastest?.data.est_wait_min != null && fastest.kind === "toilets" ? "Cea mai rapidă coadă" : "Coada"}</p>
              <p className="truncate text-16 font-semibold">{fastest ? fastest.name : "Nicio coadă urmărită acum"}</p>
            </div>
          </div>
          {fastest && (
            <div className="mt-3 flex items-end justify-between gap-3">
              {fastest.data.est_wait_min != null ? (
                <Minutes min={fastest.data.est_wait_min} />
              ) : (
                <p className="flex items-baseline gap-2">
                  <AnimatedNumber value={fastest.data.people} className="text-56 font-semibold tracking-[-0.02em]" />
                  <span className="text-16 text-fg-2">{peopleWord(fastest.data.people)} așteaptă</span>
                </p>
              )}
              {lvl && <StatusPill tone={lvl.tone} label={lvl.label} />}
            </div>
          )}
          {fastest && <Saving s={savingAt(fastest)} />}

          {/* zona principală și nivelul ei */}
          <div className="mt-4 flex items-center gap-3 border-t border-hair-d pt-4">
            <KindIcon kind="crowd" />
            <div className="min-w-0 flex-1">
              <p className="text-12 text-fg-2">Aglomerație</p>
              <p className="truncate text-16 font-semibold">{zone ? zone.name : "Fără date"}</p>
            </div>
            {(() => {
              const l = zone?.data.level ? CROWD_LEVELS[zone.data.level] : NO_DATA;
              return <StatusPill tone={l.tone} label={l.label} />;
            })()}
          </div>
        </>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-hair-d pt-3 text-12">
        <span className="text-fg-2" aria-live="polite">
          {connected ? updatedText(ago) : "Fără conexiune"}
        </span>
        <span className={`inline-flex items-center gap-1 text-14 font-semibold ${ACC_TEXT}`}>
          Vezi tot
          <ArrowRight size={16} className="transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
        </span>
      </div>
    </button>
  );
}

/* ---------- 4.2 Ecranul întreg ---------- */

type Tab = "queues" | "crowd";

function FanFull() {
  const { connected, queues, crowds, isFastest, savingAt, ago, loading, live } = useWidgetData();
  const [tab, setTab] = useState<Tab>("queues");
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "queues", label: "Cozi", count: queues.length },
    { id: "crowd", label: "Aglomerație", count: crowds.length },
  ];

  return (
    <div className="flex flex-col gap-4">
      {!connected && !loading && <OfflineNote />}

      <div className="flex items-center justify-between gap-3">
        <div role="tablist" aria-label="Ce vezi" className={`${SEG_D} flex-1`}>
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
                className={`${segItem(on, true)} flex-1 justify-center`}
              >
                {t.label}
                {t.count > 0 && <span className={`tabular-nums ${on ? "text-graphite/50" : "text-fg-3"}`}>{t.count}</span>}
              </button>
            );
          })}
        </div>
        <LiveBadge dark live={live || loading} label={live || loading ? "Live" : "Date vechi"} />
      </div>

      {loading ? (
        [0, 1, 2].map((i) => (
          <div key={i} className={`space-y-3 p-4 ${SURFACE}`}>
            <Skeleton dark className="h-10 w-2/3" />
            <Skeleton dark className="h-14 w-1/3" />
          </div>
        ))
      ) : tab === "queues" ? (
        <section id="panou-queues" role="tabpanel" aria-labelledby="tab-queues" className="flex flex-col gap-3">
          {queues.length === 0 ? (
            <div className={`p-4 ${SURFACE}`}>
              <EmptyState dark compact title="Nicio coadă urmărită acum" text="Revino peste câteva minute." />
            </div>
          ) : (
            queues.map((q) => {
              const best = isFastest(q);
              const lvl = q.fresh ? waitLevel(q.data.est_wait_min) : NO_DATA;
              const noTime = q.fresh && q.data.rate_source === "off";
              return (
                <article
                  key={`${q.camera_id}|${q.zone_id}`}
                  className={`p-4 motion-safe:animate-fade-in ${SURFACE} ${best ? "border-arctic/40" : ""} ${q.fresh ? "" : "opacity-60"}`}
                >
                  <div className="flex items-start gap-3">
                    <KindIcon kind={q.kind} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-16 font-semibold">{q.name}</h3>
                        {best && <span className="rounded-full bg-arctic px-2 py-0.5 text-12 font-semibold text-graphite">Cel mai rapid</span>}
                      </div>
                      {q.landmark && <p className="text-14 text-fg-2">{q.landmark}</p>}
                    </div>
                  </div>
                  <div className="mt-4 flex items-end justify-between gap-3">
                    {noTime ? (
                      /* coadă fără timp estimat (ritmul nu se poate măsura): doar câți oameni așteaptă */
                      <div>
                        {q.data.at_least && <p className="text-14 text-fg-2">cel puțin</p>}
                        <p className="flex items-baseline gap-2">
                          <AnimatedNumber value={q.data.people} className="text-56 font-semibold tracking-[-0.02em]" />
                          <span className="text-16 text-fg-2">{peopleWord(q.data.people)} așteaptă</span>
                        </p>
                      </div>
                    ) : (
                      <div>
                        {q.fresh ? <Minutes min={q.data.est_wait_min} /> : <p className="text-56 font-semibold text-fg-3">–</p>}
                        {q.fresh && (
                          <p className="mt-1 text-14 text-fg-2">{`${q.data.rate_source === "default" ? "estimativ · " : ""}${q.data.at_least ? "cel puțin " : ""}${q.data.people} ${peopleWord(q.data.people)} la coadă`}</p>
                        )}
                      </div>
                    )}
                    {lvl && <StatusPill tone={lvl.tone} label={lvl.label} />}
                  </div>
                  {best && <Saving s={savingAt(q)} />}
                </article>
              );
            })
          )}
        </section>
      ) : (
        <section id="panou-crowd" role="tabpanel" aria-labelledby="tab-crowd" className="flex flex-col gap-3">
          {crowds.length === 0 ? (
            <div className={`p-4 ${SURFACE}`}>
              <EmptyState dark compact title="Încă nu avem date de aglomerație" text="Revino peste câteva minute." />
            </div>
          ) : (
            crowds.map((c) => {
              const level = c.fresh && c.data.level ? c.data.level : null;
              const l = level ? CROWD_LEVELS[level] : NO_DATA;
              return (
                <article key={`${c.camera_id}|${c.zone_id}`} className={`p-4 motion-safe:animate-fade-in ${SURFACE} ${c.fresh ? "" : "opacity-60"}`}>
                  <div className="flex items-center gap-3">
                    <KindIcon kind="crowd" />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-16 font-semibold">{c.name}</h3>
                      {c.landmark && <p className="text-14 text-fg-2">{c.landmark}</p>}
                    </div>
                    <StatusPill tone={l.tone} label={l.label} />
                  </div>
                  <div className="mt-4">
                    <LevelBar level={level} />
                    <div className="mt-2 flex justify-between text-12 text-fg-3">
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

      <footer className="flex flex-col items-center gap-1 pt-2 text-12 text-fg-2">
        <span aria-live="polite">{connected ? updatedText(ago) : "Fără conexiune"}</span>
        <span className="inline-flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/icon-color.svg" alt="" className="h-3 w-auto" />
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

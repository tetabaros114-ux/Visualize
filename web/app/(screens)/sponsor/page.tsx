"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Download, FileText, Info as InfoIcon } from "@/components/icons";
import IntervalChart from "@/components/IntervalChart";
import RoleBar from "@/components/RoleBar";
import { BTN_PRIMARY, BTN_SECONDARY_L, BTN_SIZE, CARD_L, CONTAINER, LABEL, segItem, SEG_L } from "@/components/styles";
import { AnimatedNumber, ConnectionError, EmptyState, LiveBadge, Skeleton } from "@/components/ui";
import { eventsOf, isFresh, useCameras, useEngine, useNow, type BoothBucket, type BoothData } from "@/lib/engine";

/* Raportul sponsorului (specificația 7.1, redesign 12 dec), luminos. Elementul principal e pâlnia:
   trei trepte cu cifre mari, coloane care scad de la o treaptă la alta și procentul de trecere. Apoi
   3 cifre cu „ⓘ”, graficul pe intervale (curat: fără grilă) și exportul. Doar cifre agregate. */

type Stage = "passersby" | "stopped" | "entered";

const STAGES: { key: Stage; label: string; chart: string; info: string }[] = [
  { key: "passersby", label: "Trecători", chart: "Trecători", info: "Trecător = un om care a trecut prin fața standului, pe culoar." },
  { key: "stopped", label: "S-au oprit", chart: "Opriri", info: "Oprire = cel puțin 4 secunde în fața standului, aproape pe loc." },
  { key: "entered", label: "Au intrat în stand", chart: "Intrări", info: "Intrare = cel puțin 2 secunde în stand." },
];

/* Fraza „Ce vezi aici” din bara de sus (RoleBar), aceeași cu și fără date. */
const WHAT_YOU_SEE = "Câți au trecut pe culoar, câți s-au oprit, câți au intrat și cât au stat, pe intervale. Doar cifre agregate, fără imagini.";

const PERIODS = ["Azi", "Ieri", "Tot festivalul"] as const;

const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const num = (n: number) => n.toLocaleString("ro-RO");
const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

function formatDwell(s: number | null): { value: string; unit: string } {
  if (s == null) return { value: "–", unit: "" };
  if (s < 60) return { value: String(Math.round(s)), unit: "s" };
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return { value: r ? `${m}:${String(r).padStart(2, "0")}` : String(m), unit: "min" };
}

/** Vârful de trafic: intervalul de 15 minute cu cei mai mulți trecători; cât timp nu există încă două
 *  intervale cu trecători, minutul cu cei mai mulți. */
function peak(d: BoothData): { value: string; note: string } {
  const best = (bs: BoothBucket[]) => bs.reduce((a, b) => (b.passersby > a.passersby ? b : a));
  const h15 = (d.history ?? []).filter((b) => b.passersby > 0);
  if (h15.length >= 2) {
    const b = best(h15);
    return { value: `${hhmm(b.start)}–${hhmm(b.start + d.interval_s)}`, note: `${num(b.passersby)} trecători în 15 minute` };
  }
  const h1 = (d.history_1m ?? []).filter((b) => b.passersby > 0);
  if (h1.length) {
    const b = best(h1);
    return { value: hhmm(b.start), note: `minutul cu cei mai mulți trecători (${num(b.passersby)})` };
  }
  return { value: "–", note: "încă nu avem destule date" };
}

function exportCsv(name: string, d: BoothData) {
  const rows = [
    ["raport", name],
    ["de la", new Date(d.since * 1000).toLocaleString("ro-RO")],
    ["trecători", d.passersby],
    ["opriri", d.stopped],
    ["intrări", d.entered],
    ["rata de oprire", d.stop_rate ?? ""],
    ["rata de intrare", d.enter_rate ?? ""],
    ["timp mediu la stand (s)", d.avg_dwell_s ?? ""],
    [],
    ["interval (15 min)", "trecători", "opriri", "intrări"],
    ...(d.history ?? []).map((b) => [new Date(b.start * 1000).toLocaleString("ro-RO"), b.passersby, b.stopped, b.entered]),
    [],
    ["minut", "trecători", "opriri", "intrări"],
    ...(d.history_1m ?? []).map((b) => [new Date(b.start * 1000).toLocaleString("ro-RO"), b.passersby, b.stopped, b.entered]),
  ];
  const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = "raport_stand.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

/** „ⓘ”: explicația unei cifre, la apăsare (se închide la Esc sau la click în afară).
 *  `inCard`: explicația se întinde pe lățimea cardului (care trebuie să fie `relative`). */
function Info({ text, label, inCard = false }: { text: string; label: string; inCard?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);
  return (
    <span ref={box} className={`${inCard ? "" : "relative"} inline-flex print:hidden`}>
      <button
        type="button"
        aria-label={`Ce înseamnă: ${label}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="grid size-6 place-items-center rounded-full text-muted transition-colors hover:bg-black/[0.04] hover:text-graphite focus-visible:outline-2 focus-visible:outline-electric"
      >
        <InfoIcon size={16} />
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className={`absolute z-30 rounded-xl border border-o-line bg-white px-4 py-2 text-left text-[12.5px] leading-[1.45] font-normal normal-case tracking-normal text-o-text-2 shadow-[0_8px_24px_rgba(29,29,31,0.1),0_2px_4px_rgba(29,29,31,0.05)] motion-safe:animate-fade-in ${
            inCard ? "inset-x-4 top-12" : "right-0 top-8 w-64"
          }`}
        >
          {text}
        </span>
      )}
    </span>
  );
}

/* ---------------- pâlnia ---------------- */

const BAR_H = 112; // înălțimea maximă a coloanelor (px)
const PAD_MD = 24; // padding-ul treptelor pe ecran lat (md:p-6)

function Funnel({ d, stage, setStage }: { d: BoothData; stage: Stage; setStage: (s: Stage) => void }) {
  const vals = STAGES.map((s) => d[s.key]);
  const max = Math.max(1, vals[0]);
  const h = vals.map((v) => (v ? Math.max(6, Math.round((v / max) * BAR_H)) : 0));
  const rates = [pct(d.stop_rate), pct(d.enter_rate)];
  return (
    <div className="relative grid md:grid-cols-3">
      {STAGES.map((s, i) => {
        const v = vals[i];
        const on = stage === s.key;
        const share = d.passersby ? Math.round((v / d.passersby) * 100) : 0;
        return (
          <div key={s.key} className="relative flex">
            <button
              type="button"
              onClick={() => setStage(s.key)}
              aria-pressed={on}
              className={`flex w-full flex-col rounded-2xl p-4 text-left transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-electric md:p-6 ${
                on ? "bg-o-tint" : "hover:bg-polar"
              }`}
            >
              <span className={`${LABEL} pr-8 text-muted`}>{s.label}</span>
              <AnimatedNumber value={v} className="mt-4 text-56 font-semibold tracking-[-0.02em] md:text-72" />
              <span className="mt-2 text-14 text-muted">
                {i === 0 ? "toți cei care au trecut" : i === 1 ? `${rates[0]} dintre trecători` : `${rates[1]} dintre cei opriți · ${share}% din total`}
              </span>
              {/* pe telefon: bara orizontală a treptei */}
              <span className="mt-4 block h-2 w-full overflow-hidden rounded-full bg-o-bar md:hidden">
                <span className={`block h-full rounded-full transition-[width] duration-300 ease-out ${on ? "bg-electric" : "bg-electric/35"}`} style={{ width: `${(v / max) * 100}%` }} />
              </span>
              {/* pe ecran lat: coloana treptei, aliniată jos */}
              <span aria-hidden className="mt-6 hidden items-end md:flex" style={{ height: BAR_H }}>
                <span
                  className={`block w-full rounded-lg border-t-[3px] border-electric transition-[height,background] duration-300 ease-out ${
                    on ? "bg-[linear-gradient(180deg,var(--electric),rgba(153,231,253,0.55))]" : "bg-o-bar"
                  }`}
                  style={{ height: h[i] }}
                />
              </span>
            </button>
            <span className="absolute right-3 top-3 md:right-5 md:top-5">
              <Info text={s.info} label={s.label} />
            </span>
          </div>
        );
      })}

      {/* „curgerea” de la o treaptă la alta și procentul de trecere, pe granița dintre trepte */}
      {[0, 1].map((i) => (
        <div
          key={i}
          aria-hidden
          className="pointer-events-none absolute hidden md:block"
          style={{ left: `calc(${(i + 1) * 33.333}% - ${PAD_MD}px)`, bottom: PAD_MD, width: PAD_MD * 2, height: BAR_H }}
        >
          <svg width={PAD_MD * 2} height={BAR_H} className="block">
            <path d={`M0,${BAR_H - h[i]} L${PAD_MD * 2},${BAR_H - h[i + 1]} L${PAD_MD * 2},${BAR_H} L0,${BAR_H} Z`} fill="rgba(14, 132, 242, 0.06)" />
          </svg>
          <span className="absolute bottom-2 left-1/2 inline-flex h-7 -translate-x-1/2 items-center rounded-full border border-o-line bg-white px-2.5 text-14 font-semibold tabular-nums shadow-[0_1px_2px_rgba(29,29,31,0.04)]">
            {rates[i]}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ---------------- cifrele ---------------- */

function Figure({ label, info, value, unit, note }: { label: string; info: string; value: React.ReactNode; unit?: string; note?: string }) {
  return (
    <div className={`relative flex flex-col p-6 ${CARD_L}`}>
      <div className="flex items-center gap-1">
        <span className={`${LABEL} text-muted`}>{label}</span>
        <Info text={info} label={label} inCard />
      </div>
      <p className="mt-4 flex items-baseline gap-2">
        <span className="text-48 font-semibold tracking-[-0.02em] tabular-nums md:text-56">{value}</span>
        {unit && <span className="text-20 text-muted">{unit}</span>}
      </p>
      {note && <p className="mt-2 text-14 text-muted">{note}</p>}
    </div>
  );
}

/* ---------------- stări ---------------- */

function PageHead({ title, meta }: { title: string; meta?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className={`${LABEL} text-muted`}>Raport pentru sponsor</p>
      <h1 className="mt-2 text-balance text-32 font-semibold tracking-[-0.02em] md:text-48">{title}</h1>
      {meta && <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-14 text-muted">{meta}</div>}
    </div>
  );
}

export default function SponsorPage() {
  const { connected, latest } = useEngine();
  const cameras = useCameras(5000);
  const now = useNow(2000);
  const booths = eventsOf<BoothData>(latest, "booth");
  const [picked, setPicked] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("stopped");
  const [gran, setGran] = useState<"1m" | "15m">("1m");
  const [t0, setT0] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setT0(Date.now()), 0);
    return () => clearTimeout(id);
  }, []);

  const ev = booths.find((b) => b.camera_id === picked) ?? booths[0];
  const cam = cameras.find((c) => c.id === ev?.camera_id);
  const name = cam?.public_name || cam?.name || ev?.camera_id || "Standul partenerului";
  const d = ev?.data;

  if (!d) {
    const failed = !connected && t0 > 0 && now - t0 > 4000;
    return (
      <>
        <RoleBar current="sponsor" whatYouSee={WHAT_YOU_SEE} />
        <main className={`${CONTAINER} flex flex-col gap-8 py-8 md:py-10`}>
          <PageHead title="Raportul standului" />
          {failed ? (
            <div className={`p-6 md:p-8 ${CARD_L}`}>
              <ConnectionError />
            </div>
          ) : connected ? (
            <div className={`p-6 md:p-8 ${CARD_L}`}>
              <EmptyState title="Nimic de raportat încă" text="Camera standului nu trimite date. Cifrele apar aici imediat ce pornește." />
            </div>
          ) : (
            <div role="status" aria-label="Se încarcă" className="flex flex-col gap-6">
              <div className={`grid gap-6 p-6 md:grid-cols-3 md:p-8 ${CARD_L}`}>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-4">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-16 w-40" />
                    <Skeleton className="h-32 w-full" />
                  </div>
                ))}
              </div>
              <div className="grid gap-6 md:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-40 rounded-2xl" />
                ))}
              </div>
            </div>
          )}
        </main>
      </>
    );
  }

  const buckets: BoothBucket[] = (gran === "1m" ? d.history_1m : d.history) ?? [];
  const size = gran === "1m" ? 60 : d.interval_s;
  const st = STAGES.find((s) => s.key === stage)!;
  const fresh = isFresh(ev.ts, now);
  const dwell = formatDwell(d.avg_dwell_s);
  const top = peak(d);

  return (
    <>
      <RoleBar current="sponsor" whatYouSee={WHAT_YOU_SEE} />
      <main className={`${CONTAINER} flex flex-col gap-8 py-8 md:py-10`}>
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
          <PageHead
            title={name}
            meta={
              <>
                <LiveBadge live={fresh} />
                <span>Azi, de la {hhmm(d.since)}</span>
                <span>
                  Acum: <span className="font-semibold tabular-nums text-graphite">{d.in_front}</span> în fața standului,{" "}
                  <span className="font-semibold tabular-nums text-graphite">{d.inside}</span> în stand
                </span>
              </>
            }
          />

          <div className="flex flex-col items-start gap-4 sm:items-end print:hidden">
            <div role="radiogroup" aria-label="Perioada" className={SEG_L}>
              {PERIODS.map((p, i) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={i === 0}
                  disabled={i > 0}
                  title={i > 0 ? "La demo avem doar ziua de azi" : undefined}
                  className={`${segItem(i === 0)} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              {booths.length > 1 &&
                booths.map((b) => (
                  <button
                    key={b.camera_id}
                    type="button"
                    onClick={() => setPicked(b.camera_id)}
                    aria-pressed={b.camera_id === ev.camera_id}
                    className={`${BTN_SECONDARY_L} ${BTN_SIZE.md} ${b.camera_id === ev.camera_id ? "border-graphite" : ""}`}
                  >
                    {cameras.find((c) => c.id === b.camera_id)?.public_name ?? b.camera_id}
                  </button>
                ))}
              <button type="button" onClick={() => exportCsv(name, d)} className={`${BTN_SECONDARY_L} ${BTN_SIZE.md}`}>
                <FileText size={16} /> Exportă CSV
              </button>
              <button type="button" onClick={() => window.print()} className={`${BTN_PRIMARY} ${BTN_SIZE.md}`}>
                <Download size={16} /> Descarcă raportul
              </button>
            </div>
          </div>
        </header>

        {/* pâlnia: elementul principal al paginii */}
        <section aria-labelledby="palnia" className={`p-2 md:p-4 ${CARD_L}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4 md:px-6 md:pt-4">
            <h2 id="palnia" className="text-20 font-semibold">
              Pâlnia standului
            </h2>
            <p className="text-14 text-muted print:hidden">Alege o treaptă ca s-o vezi pe intervale.</p>
          </div>
          <div className="mt-2">
            <Funnel d={d} stage={stage} setStage={setStage} />
          </div>
        </section>

        {/* cele 3 cifre */}
        <section aria-label="Cifrele standului" className="grid gap-6 md:grid-cols-3">
          <Figure
            label="Timp mediu la stand"
            info="Media timpului petrecut în fața standului și în stand, pentru cei care s-au oprit sau au intrat."
            value={dwell.value}
            unit={dwell.unit}
            note="pentru cei care s-au oprit sau au intrat"
          />
          <Figure
            label="Vârful de trafic"
            info="Intervalul de 15 minute cu cei mai mulți trecători. Până există două intervale întregi, minutul cu cei mai mulți."
            value={top.value}
            note={top.note}
          />
          <Figure
            label="Rata de oprire"
            info="Câți dintre trecători s-au oprit cel puțin 4 secunde în fața standului."
            value={d.stop_rate == null ? "–" : <AnimatedNumber value={Math.round(d.stop_rate * 100)} />}
            unit={d.stop_rate == null ? undefined : "%"}
            note={`${num(d.stopped)} din ${num(d.passersby)} trecători`}
          />
        </section>

        {/* graficul pe intervale */}
        <section aria-labelledby="grafic" className={`p-6 md:p-8 ${CARD_L}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 id="grafic" className="text-20 font-semibold">
              {st.chart} {gran === "1m" ? "pe minut" : "pe intervale de 15 minute"}
            </h2>
            <div className="flex flex-wrap gap-3 print:hidden">
              <div className={SEG_L} role="group" aria-label="Treapta din pâlnie">
                {STAGES.map((s) => (
                  <button key={s.key} type="button" onClick={() => setStage(s.key)} aria-pressed={stage === s.key} className={segItem(stage === s.key)}>
                    {s.chart}
                  </button>
                ))}
              </div>
              <div className={SEG_L} role="group" aria-label="Mărimea intervalului">
                {(["1m", "15m"] as const).map((g) => (
                  <button key={g} type="button" onClick={() => setGran(g)} aria-pressed={gran === g} className={segItem(gran === g)}>
                    {g === "1m" ? "Pe minut" : "Pe 15 minute"}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-6">
            {buckets.length ? (
              <IntervalChart bars={buckets.map((b) => ({ start: b.start, value: b[stage] }))} size={size} label={st.chart} />
            ) : (
              <EmptyState title="Încă nu e niciun interval complet" text="Primul interval apare după primul minut de date." />
            )}
          </div>
        </section>

        <p className="max-w-3xl text-12 text-muted">
          Oprire = cel puțin 4 secunde în fața standului, aproape pe loc. Intrare = cel puțin 2 secunde în stand. Oamenii sunt
          numărați anonim, fără fețe și fără imagini salvate. În grupuri strânse o parte dintre oameni nu se văd, deci cifrele
          sunt mai degrabă minime.
        </p>
      </main>
    </>
  );
}

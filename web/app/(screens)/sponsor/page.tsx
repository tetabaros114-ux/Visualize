"use client";

import { useEffect, useId, useRef, useState } from "react";
import IntervalChart from "@/components/IntervalChart";
import LiveDot from "@/components/LiveDot";
import RoleBar from "@/components/RoleBar";
import { BTN_PRIMARY_LIGHT, BTN_SECONDARY_LIGHT, CARD_LIGHT, EASE, EYEBROW, SIZE } from "@/components/vz";
import { eventsOf, isFresh, useCameras, useEngine, useNow, type BoothBucket, type BoothData } from "@/lib/engine";

/* Raportul sponsorului (specificația 7.1), luminos, după design/DESIGN_RULES.md: pâlnia e elementul
   principal (trepte apăsabile, procentul dintre trepte), apoi 3 cifre cu „ⓘ”, graficul pe intervale
   și exportul. Sponsorul vede doar cifre agregate, fără imagini. */

type Stage = "passersby" | "stopped" | "entered";

const STAGES: { key: Stage; label: string; chart: string; info: string }[] = [
  { key: "passersby", label: "Trecători", chart: "Trecători", info: "Trecător = un om care a trecut prin fața standului, pe culoar." },
  { key: "stopped", label: "S-au oprit", chart: "Opriri", info: "Oprire = cel puțin 4 secunde în fața standului, aproape pe loc." },
  { key: "entered", label: "Au intrat în stand", chart: "Intrări", info: "Intrare = cel puțin 2 secunde în stand." },
];

/* Fraza „Ce vezi aici” din bara de sus (RoleBar), aceeași cu și fără date. */
const WHAT_YOU_SEE =
  "Raportul standului: câți au trecut pe culoar, câți s-au oprit în față, câți au intrat și cât au stat, pe intervale. Doar cifre agregate, fără imagini cu oamenii.";

const PERIODS = ["Azi", "Ieri", "Tot festivalul"] as const;

const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const num = (n: number) => n.toLocaleString("ro-RO");

function formatDwell(s: number | null): { value: string; unit: string } {
  if (s == null) return { value: "–", unit: "" };
  if (s < 60) return { value: String(Math.round(s)), unit: "s" };
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return { value: r ? `${m}:${String(r).padStart(2, "0")}` : String(m), unit: "min" };
}

const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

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

/** „ⓘ”: explicația unei cifre, la apăsare (se închide la Esc sau la click în afară). */
/** `inCard`: explicația se întinde pe lățimea cardului (care trebuie să fie `relative`), nu sub iconiță. */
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
        className="grid size-6 place-items-center rounded-full text-muted transition-colors hover:bg-polar hover:text-graphite focus-visible:outline-2 focus-visible:outline-electric"
      >
        <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
          <circle cx="8" cy="8" r="6.5" />
          <path d="M8 7.2v4M8 4.9v.1" strokeWidth="1.9" />
        </svg>
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className={`absolute z-30 ${inCard ? "inset-x-4 top-12" : "right-0 top-8 w-64"} rounded-xl bg-graphite p-3 text-left text-[13px] font-normal leading-relaxed text-polar shadow-[0_12px_32px_rgba(29,29,31,0.25)]`}
        >
          {text}
        </span>
      )}
    </span>
  );
}

/** Cifra mare cu unitatea mai mică și atenuată (DESIGN_RULES, „cifrele importante”). */
function Figure({ label, info, value, unit, note }: { label: string; info: string; value: string; unit?: string; note?: string }) {
  return (
    <div className={`relative flex flex-col p-5 md:p-6 ${CARD_LIGHT}`}>
      <div className="flex items-center gap-1.5 text-sm font-medium text-muted">
        {label}
        <Info text={info} label={label} inCard />
      </div>
      <p className="mt-2">
        <span className="text-[2.6rem] font-bold leading-none tracking-[-0.025em] tabular-nums md:text-5xl">{value}</span>
        {unit && <span className="ml-1.5 text-lg font-medium text-muted">{unit}</span>}
      </p>
      {note && <p className="mt-2 text-[13px] text-muted">{note}</p>}
    </div>
  );
}

/** Legătura dintre două trepte ale pâlniei: săgeata și procentul. */
function Step({ rate, text }: { rate: string; text: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-1 md:h-full md:flex-col md:gap-1.5 md:px-1 md:py-0">
      <svg viewBox="0 0 24 24" className="size-5 rotate-90 text-axis md:rotate-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
      <span className="rounded-full bg-glacier px-2.5 py-1 text-[13px] font-bold tabular-nums text-graphite">{rate}</span>
      <span className="text-xs text-muted md:text-center">{text}</span>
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

  const ev = booths.find((b) => b.camera_id === picked) ?? booths[0];
  const cam = cameras.find((c) => c.id === ev?.camera_id);
  const name = cam?.public_name || cam?.name || ev?.camera_id || "Standul partenerului";
  const d = ev?.data;

  if (!d) {
    return (
      <>
        <RoleBar current="sponsor" whatYouSee={WHAT_YOU_SEE} />
        <main className="mx-auto w-full max-w-6xl px-5 py-10 md:px-8">
          <p className={`${EYEBROW} text-muted`}>Raport pentru sponsor</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-[-0.02em]">Raportul standului</h1>
          {connected ? (
            <p className={`mt-6 p-8 text-center text-muted ${CARD_LIGHT}`} role="status">
              Nimic de raportat încă: camera standului nu trimite date.
            </p>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-3" role="status" aria-label="Se încarcă">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-40 animate-pulse rounded-2xl bg-white" />
              ))}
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
  const rates = [
    { rate: pct(d.stop_rate), text: "s-au oprit" },
    { rate: pct(d.enter_rate), text: "dintre ei au intrat" },
  ];

  return (
    <>
      <RoleBar current="sponsor" whatYouSee={WHAT_YOU_SEE} />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 md:px-8 md:py-10">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
          <div className="min-w-0">
            <p className={`${EYEBROW} text-muted`}>Raport pentru sponsor</p>
            <h1 className="mt-2 text-balance text-4xl font-extrabold leading-[1.05] tracking-[-0.02em] md:text-5xl">{name}</h1>
            <p className="mt-3 flex items-center gap-2 text-sm text-muted">
              <LiveDot live={fresh} />
              <span>
                {fresh ? "Live" : "Fără date recente"} · de la {hhmm(d.since)}
              </span>
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 sm:items-end print:hidden">
            <div role="radiogroup" aria-label="Perioada" className="inline-flex rounded-full bg-white p-1 ring-1 ring-inset ring-graphite/[0.06]">
              {PERIODS.map((p, i) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={i === 0}
                  disabled={i > 0}
                  title={i > 0 ? "La demo avem doar ziua de azi" : undefined}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    i === 0 ? "bg-graphite text-white" : "text-muted disabled:cursor-not-allowed disabled:opacity-60"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {booths.length > 1 &&
                booths.map((b) => (
                  <button
                    key={b.camera_id}
                    type="button"
                    onClick={() => setPicked(b.camera_id)}
                    aria-pressed={b.camera_id === ev.camera_id}
                    className={`${b.camera_id === ev.camera_id ? BTN_PRIMARY_LIGHT : BTN_SECONDARY_LIGHT} ${SIZE.md}`}
                  >
                    {cameras.find((c) => c.id === b.camera_id)?.public_name ?? b.camera_id}
                  </button>
                ))}
              <button type="button" onClick={() => exportCsv(name, d)} className={`${BTN_SECONDARY_LIGHT} ${SIZE.md}`}>
                Exportă CSV
              </button>
              <button type="button" onClick={() => window.print()} className={`${BTN_PRIMARY_LIGHT} ${SIZE.md}`}>
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
                </svg>
                Descarcă raportul (PDF)
              </button>
            </div>
          </div>
        </header>

        {/* pâlnia: elementul principal al paginii */}
        <section aria-labelledby="palnia" className={`p-5 md:p-7 ${CARD_LIGHT}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="palnia" className="text-xl font-bold tracking-[-0.02em]">
              Pâlnia standului
            </h2>
            <p className="text-sm text-muted print:hidden">Apasă pe o treaptă ca s-o vezi pe intervale.</p>
          </div>
          <ol className="mt-5 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] md:items-stretch md:gap-3">
            {STAGES.map((s, i) => {
              const v = d[s.key];
              const w = d.passersby ? (v / d.passersby) * 100 : 0;
              const on = stage === s.key;
              return (
                <li key={s.key} className="contents">
                  {i > 0 && <Step {...rates[i - 1]} />}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setStage(s.key)}
                      aria-pressed={on}
                      className={`flex h-full w-full flex-col rounded-2xl p-4 text-left transition-[background-color,box-shadow,translate] duration-200 ${EASE} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-electric md:p-5 ${
                        on ? "bg-glacier/35 ring-2 ring-inset ring-electric" : "bg-polar hover:-translate-y-px hover:bg-glacier/20"
                      }`}
                    >
                      <span className="pr-7 text-sm font-semibold">{s.label}</span>
                      <span className="mt-3 text-5xl font-bold leading-none tracking-[-0.025em] tabular-nums md:text-[3.5rem]">{num(v)}</span>
                      <span className="mt-4 block h-2 w-full overflow-hidden rounded-full bg-white">
                        <span
                          className="block h-full rounded-full bg-electric transition-[width] duration-500"
                          style={{ width: `${Math.max(w, v ? 2 : 0)}%` }}
                        />
                      </span>
                      <span className="mt-2 text-xs text-muted">{i === 0 ? "100%" : `${Math.round(w)}% din trecători`}</span>
                    </button>
                    <span className="absolute right-3 top-3.5 md:right-4 md:top-4">
                      <Info text={s.info} label={s.label} />
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* cele 3 cifre */}
        <section aria-label="Cifrele standului" className="grid gap-4 md:grid-cols-3">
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
            value={d.stop_rate == null ? "–" : String(Math.round(d.stop_rate * 100))}
            unit={d.stop_rate == null ? undefined : "%"}
            note={`${num(d.stopped)} din ${num(d.passersby)} trecători`}
          />
        </section>

        {/* acum, la stand */}
        <section aria-label="Acum la stand" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Acum:</span>
          {(
            [
              ["în fața standului", d.in_front],
              ["în stand", d.inside],
            ] as const
          ).map(([t, v]) => (
            <span key={t} className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 ring-1 ring-inset ring-graphite/[0.06]">
              <LiveDot live={fresh} />
              <b className="font-bold tabular-nums">{v}</b> {t}
            </span>
          ))}
        </section>

        {/* graficul pe intervale */}
        <section aria-labelledby="grafic" className={`p-5 md:p-7 ${CARD_LIGHT}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="grafic" className="text-xl font-bold tracking-[-0.02em]">
              {st.chart} {gran === "1m" ? "pe minut" : "pe intervale de 15 minute"}
            </h2>
            <div className="flex rounded-full bg-polar p-1 text-sm print:hidden" role="group" aria-label="Mărimea intervalului">
              {(["1m", "15m"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGran(g)}
                  aria-pressed={gran === g}
                  className={`rounded-full px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-electric ${
                    gran === g ? "bg-white shadow-[0_1px_3px_rgba(29,29,31,0.12)]" : "text-muted hover:text-graphite"
                  }`}
                >
                  {g === "1m" ? "Pe minut" : "Pe 15 minute"}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4">
            {buckets.length ? (
              <IntervalChart bars={buckets.map((b) => ({ start: b.start, value: b[stage] }))} size={size} label={st.chart} />
            ) : (
              <p className="py-10 text-center text-muted">Încă nu e niciun interval complet.</p>
            )}
          </div>
        </section>

        <p className="max-w-3xl text-xs leading-relaxed text-muted">
          Oprire = cel puțin 4 secunde în fața standului, aproape pe loc. Intrare = cel puțin 2 secunde în stand. Oamenii sunt
          numărați anonim, fără fețe și fără imagini salvate. În grupuri strânse o parte dintre oameni nu se văd, deci cifrele
          sunt mai degrabă minime.
        </p>
      </main>
    </>
  );
}

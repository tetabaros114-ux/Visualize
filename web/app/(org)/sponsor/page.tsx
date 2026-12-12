"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Download, FileText, Footprints, Info as InfoIcon, Timer, TrendingUp } from "@/components/icons";
import IntervalChart from "@/components/IntervalChart";
import { ConnNote, Kpi } from "@/components/org/cards";
import Odo from "@/components/org/Odo";
import { Seg } from "@/components/org/bits";
import { EmptyState, Skeleton } from "@/components/ui";
import { BOOTH_COST_KEY, costPerVisitor, formatDwell, formatEuro, hhmm, num, parseEuro, peak, pct } from "@/lib/booth";
import { eventsOf, isFresh, useCameras, useEngine, useNow, type BoothBucket, type BoothData } from "@/lib/engine";
import { anim } from "@/lib/org";
import { usePref } from "@/lib/prefs";

/* Standuri: raportul pe care festivalul îl dă sponsorului (specificația 7.1), în cadrul comun și cu
   piesele designului v3 al lui Flo (cardurile cu cifre, graficul cu bare cu capac, butoanele). Elementul
   principal e pâlnia: trei trepte, coloane care scad de la o treaptă la alta și procentul de trecere.
   Apoi 3 cifre cu „ⓘ”, graficul pe intervale și exportul. Doar cifre agregate. */

type Stage = "passersby" | "stopped" | "entered";

const STAGES: { key: Stage; label: string; chart: string; info: string }[] = [
  { key: "passersby", label: "Trecători", chart: "Trecători", info: "Trecător = un om care a trecut prin fața standului, pe culoar." },
  { key: "stopped", label: "S-au oprit", chart: "Opriri", info: "Oprire = cel puțin 4 secunde în fața standului, aproape pe loc." },
  { key: "entered", label: "Au intrat în stand", chart: "Intrări", info: "Intrare = cel puțin 2 secunde în stand." },
];

const PERIODS = ["Azi", "Ieri", "Tot festivalul"] as const;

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
        className="grid size-8 place-items-center rounded-full text-o-text-3 transition-colors hover:text-graphite focus-visible:outline-2 focus-visible:outline-electric"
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
              className={`flex w-full flex-col rounded-xl p-4 text-left transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-electric md:p-6 ${
                on ? "bg-o-tint" : "hover:bg-polar"
              }`}
            >
              <span className="flex h-8 items-center pr-8 text-[13.5px] font-medium text-o-text-2">{s.label}</span>
              <Odo value={num(v)} className="mt-4 text-48 leading-none font-semibold tracking-[-0.02em]" delay={250 + i * 80} />
              <span className="mt-2 text-[12.5px] text-o-text-2">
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
            <span className="absolute right-4 top-4 md:right-6 md:top-6">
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

/* ---------------- costul standului ---------------- */

/** „Cât a costat standul?”: opțional. Cu suma scrisă, costul pe vizitator oprit și pe vizitator intrat,
 *  din cifrele reale ale standului; gol = doar câmpul. Suma stă în acest browser (o ia și raportul). */
function CostCard({ d, i }: { d: BoothData; i: number }) {
  const [text, setText] = usePref(BOOTH_COST_KEY, "");
  const [touched, setTouched] = useState(false);
  const cost = parseEuro(text);
  const invalid = text.trim() !== "" && cost == null;
  const per = costPerVisitor(cost, d);
  return (
    <section aria-label="Costul standului" className="card flex flex-wrap items-start gap-x-12 gap-y-6 p-6" {...anim(i)}>
      <div className="flex w-full flex-col gap-2 sm:w-60">
        <label htmlFor="cost-stand" className="text-[13.5px] font-medium">
          Cât a costat standul? (€)
        </label>
        <div className="relative">
          <input
            id="cost-stand"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            placeholder="Opțional"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={touched && invalid}
            aria-describedby="cost-ajutor"
            className={`h-10 w-full rounded-lg border bg-white pl-4 pr-10 text-14 tabular-nums text-graphite outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-o-text-3 focus:border-electric focus:shadow-[0_0_0_3px_rgba(14,132,242,0.15)] ${
              touched && invalid ? "border-critical-ink" : "border-o-line-2"
            }`}
          />
          <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-14 text-o-text-3">
            €
          </span>
        </div>
        <p id="cost-ajutor" className={`text-12 ${touched && invalid ? "text-critical-ink" : "text-o-text-3"}`}>
          {touched && invalid ? "Scrie doar suma, în cifre." : "Rămâne doar în acest browser."}
        </p>
      </div>
      {per && per.stopped != null && (
        <CostFact label="Cost pe vizitator oprit" value={per.stopped} foot={`${num(d.stopped)} vizitatori opriți de la ${hhmm(d.since)}`} />
      )}
      {per && per.entered != null && (
        <CostFact label="Cost pe vizitator intrat" value={per.entered} foot={`${num(d.entered)} vizitatori intrați de la ${hhmm(d.since)}`} />
      )}
    </section>
  );
}

function CostFact({ label, value, foot }: { label: string; value: number; foot: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2" aria-live="polite">
      <p className="flex h-[19px] items-center text-[13.5px] font-medium text-o-text-2">{label}</p>
      <p className="flex h-10 items-center text-[30px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{formatEuro(value)}</p>
      <p className="text-12 text-o-text-2">{foot}</p>
    </div>
  );
}

/* ---------------- pagina ---------------- */

const PERIOD_ITEMS = PERIODS.map((p, i) => ({ id: p, label: p, disabled: i > 0, title: i > 0 ? "La demo avem doar ziua de azi" : undefined }));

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
        <ConnNote />
        {failed ? null : connected ? (
          <div className="card p-6" {...anim(0)}>
            <EmptyState title="Nimic de raportat încă" text="Camera standului nu trimite date. Cifrele apar aici imediat ce pornește." />
          </div>
        ) : (
          <div role="status" aria-label="Se încarcă" className="flex flex-col gap-4">
            <div className="card grid gap-6 p-6 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-4">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-12 w-32" />
                  <Skeleton className="h-28 w-full" />
                </div>
              ))}
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-36 rounded-2xl" />
              ))}
            </div>
          </div>
        )}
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
      <ConnNote />
      {/* antetul raportului: standul, de când, ce e acum; perioada și exportul */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3" {...anim(0)}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <h2 className="text-20 font-semibold tracking-[-0.01em]">{name}</h2>
          <span className={`live sm ${fresh ? "" : "off"}`}>
            <span className="ldot" />
            {fresh ? "LIVE" : "Fără date noi"}
          </span>
          <span className="text-[12.5px] text-o-text-2">
            Azi, de la {hhmm(d.since)}
            <span className="dotsep">·</span>
            Acum: <b className="font-semibold text-graphite">{d.in_front}</b> în fața standului, <b className="font-semibold text-graphite">{d.inside}</b> în stand
          </span>
        </div>
        <span className="sp" />
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Seg label="Perioada" value={PERIODS[0]} onChange={() => {}} items={PERIOD_ITEMS} />
          {booths.length > 1 &&
            booths.map((b) => (
              <button key={b.camera_id} type="button" className="btn" aria-pressed={b.camera_id === ev.camera_id} onClick={() => setPicked(b.camera_id)}>
                {cameras.find((c) => c.id === b.camera_id)?.public_name ?? b.camera_id}
              </button>
            ))}
          <button type="button" className="btn" onClick={() => exportCsv(name, d)}>
            <Download size={16} strokeWidth={1.75} /> Exportă CSV
          </button>
          <Link className="btn btn-p" href={`/sponsor/raport?cam=${encodeURIComponent(ev.camera_id)}`}>
            <FileText size={16} strokeWidth={1.75} /> Raport pentru sponsor
          </Link>
        </div>
      </div>

      {/* pâlnia: elementul principal al paginii */}
      <section aria-labelledby="palnia" className="card p-2 md:p-2" {...anim(1)}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 md:px-6 md:pt-4">
          <h2 id="palnia" className="text-14 font-semibold">
            Pâlnia standului
          </h2>
          <p className="text-12 text-o-text-3 print:hidden">Alege o treaptă ca s-o vezi pe intervale.</p>
        </div>
        <Funnel d={d} stage={stage} setStage={setStage} />
      </section>

      {/* cele 3 cifre, ca toate cardurile cu cifre din platformă */}
      <section aria-label="Cifrele standului" className="kpis">
        <Kpi
          i={2}
          icon={Timer}
          label="Timp mediu la stand"
          info="Media timpului petrecut în fața standului și în stand, pentru cei care s-au oprit sau au intrat."
          value={dwell.value === "–" ? null : dwell.value}
          unit={dwell.unit}
          foot={<span className="tx">pentru cei care s-au oprit sau au intrat</span>}
        />
        <Kpi
          i={3}
          icon={TrendingUp}
          label="Vârful de trafic"
          info="Intervalul de 15 minute cu cei mai mulți trecători. Până există două intervale întregi, minutul cu cei mai mulți."
          value={top.value === "–" ? null : top.value}
          foot={<span className="tx">{top.note}</span>}
        />
        <Kpi
          i={4}
          icon={Footprints}
          label="Rata de oprire"
          info="Câți dintre trecători s-au oprit cel puțin 4 secunde în fața standului."
          value={d.stop_rate == null ? null : String(Math.round(d.stop_rate * 100))}
          unit={d.stop_rate == null ? undefined : "%"}
          foot={
            <span className="tx">
              {num(d.stopped)} din {num(d.passersby)} trecători
            </span>
          }
        />
      </section>

      {/* costul standului (opțional): costul pe vizitator oprit și intrat */}
      <CostCard d={d} i={5} />

      {/* graficul pe intervale */}
      <section aria-labelledby="grafic" className="card cc" {...anim(6)}>
        <div className="hd" style={{ flexWrap: "wrap", height: "auto", rowGap: 8 }}>
          <h2 id="grafic" className="hd-t b">
            {st.chart} {gran === "1m" ? "pe minut" : "pe intervale de 15 minute"}
          </h2>
          <span className="sp" />
          <div className="flex flex-wrap gap-2 print:hidden">
            <Seg label="Treapta din pâlnie" value={stage} onChange={setStage} items={STAGES.map((s) => ({ id: s.key, label: s.chart }))} />
            <Seg
              label="Mărimea intervalului"
              value={gran}
              onChange={setGran}
              items={[
                { id: "1m", label: "Pe minut" },
                { id: "15m", label: "Pe 15 minute" },
              ]}
            />
          </div>
        </div>
        {buckets.length ? (
          <IntervalChart bars={buckets.map((b) => ({ start: b.start, value: b[stage] }))} size={size} label={st.chart} />
        ) : (
          <EmptyState title="Încă nu e niciun interval complet" text="Primul interval apare după primul minut de date." />
        )}
      </section>

      <p className="max-w-3xl text-12 text-o-text-3" {...anim(7)}>
        Oprire = cel puțin 4 secunde în fața standului, aproape pe loc. Intrare = cel puțin 2 secunde în stand. Oamenii sunt
        numărați anonim, fără fețe și fără imagini salvate. În grupuri strânse o parte dintre oameni nu se văd, deci cifrele
        sunt mai degrabă minime.
      </p>
    </>
  );
}

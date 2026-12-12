"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, Download } from "@/components/icons";
import { BTN_PRIMARY, BTN_SECONDARY_L, BTN_SIZE } from "@/components/styles";
import { EmptyState, Skeleton } from "@/components/ui";
import { BOOTH_COST_KEY, costPerVisitor, formatDwell, formatEuro, hhmm, num, parseEuro, peak, pct } from "@/lib/booth";
import { eventsOf, isFresh, useCameras, useEngine, useNow, type BoothData } from "@/lib/engine";
import { usePref, useQuery } from "@/lib/prefs";
import "./raport.css";

/* Raportul pentru sponsor: o pagină curată, de printat (Cmd+P → Salvează ca PDF). E produsul pe care
   organizatorul îl vinde sponsorului: cifrele standului, pâlnia (trec → se opresc → intră), timpul
   mediu, vârful de trafic și ora. Doar cifre din engine (modulul `booth`), aceleași ca pe pagina
   Standuri; costul pe vizitator apare doar dacă organizatorul a scris costul standului acolo.
   `?cam=` alege standul (implicit primul). Fără meniul platformei: pe hârtie rămâne doar foaia. */

const day = (ms: number) => new Date(ms).toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const clock = (ms: number) => new Date(ms).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

function Toolbar() {
  return (
    <div className="mx-auto flex w-full max-w-[794px] flex-wrap items-center gap-4 print:hidden">
      <Link href="/sponsor" className={`${BTN_SECONDARY_L} ${BTN_SIZE.lg}`}>
        <ChevronLeft size={16} strokeWidth={1.75} /> Înapoi la Standuri
      </Link>
      <span className="flex-1" />
      <span className="hidden text-[13px] text-o-text-2 sm:inline">Cmd+P → Salvează ca PDF</span>
      <button type="button" className={`${BTN_PRIMARY} ${BTN_SIZE.lg}`} onClick={() => window.print()}>
        <Download size={16} strokeWidth={1.75} /> Printează sau salvează PDF
      </button>
    </div>
  );
}

function Funnel({ d }: { d: BoothData }) {
  const max = Math.max(1, d.passersby);
  const rows = [
    { label: "Trec pe lângă stand", value: d.passersby, note: "toți cei care au trecut prin fața standului" },
    { label: "Se opresc", value: d.stopped, note: `${pct(d.stop_rate)} dintre cei care au trecut` },
    { label: "Intră în stand", value: d.entered, note: `${pct(d.enter_rate)} dintre cei care s-au oprit` },
  ];
  return (
    <ol className="rp-funnel">
      {rows.map((r, i) => (
        <li key={r.label}>
          <span className="rp-step" aria-hidden>
            {i + 1}
          </span>
          <div className="rp-fl">
            <p className="text-14 font-semibold">{r.label}</p>
            <p className="text-12 text-o-text-2">{r.note}</p>
          </div>
          <p className="rp-fv">{num(r.value)}</p>
          <div className="rp-bar" aria-hidden>
            <span style={{ width: `${r.value ? Math.max(1.5, (r.value / max) * 100) : 0}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Fact({ label, value, unit, note }: { label: string; value: string; unit?: string; note: string }) {
  return (
    <div className="rp-fact">
      <p className="text-[13px] font-medium text-o-text-2">{label}</p>
      <p className="mt-2 flex items-baseline gap-1">
        <span className="text-24 font-semibold tracking-[-0.02em] tabular-nums">{value}</span>
        {unit && <span className="text-[13px] text-o-text-2">{unit}</span>}
      </p>
      <p className="mt-1 text-12 text-o-text-2">{note}</p>
    </div>
  );
}

export default function SponsorReport() {
  const { connected, latest } = useEngine();
  const cameras = useCameras(10000);
  const now = useNow(1000);
  const camParam = useQuery("cam");
  const [costText] = usePref(BOOTH_COST_KEY, "");
  const [t0, setT0] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setT0(Date.now()), 0);
    return () => clearTimeout(id);
  }, []);

  const booths = eventsOf<BoothData>(latest, "booth");
  const ev = booths.find((b) => b.camera_id === camParam) ?? booths[0];
  const d = ev?.data;
  const cam = cameras.find((c) => c.id === ev?.camera_id);
  const name = cam?.public_name || cam?.name || ev?.camera_id || "Standul partenerului";

  if (!d || !now) {
    const failed = !connected && t0 > 0 && now - t0 > 4000;
    return (
      <main className="rp flex-1 bg-polar px-4 py-8 text-graphite sm:px-8">
        <Toolbar />
        <article className="rp-sheet mt-6">
          {connected || failed ? (
            <EmptyState title="Nimic de raportat încă" text="Camera standului nu trimite date. Raportul apare aici imediat ce pornește." />
          ) : (
            <div role="status" aria-label="Se încarcă" className="flex flex-col gap-6">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}
        </article>
      </main>
    );
  }

  const fresh = isFresh(ev.ts, now);
  const dwell = formatDwell(d.avg_dwell_s);
  const top = peak(d);
  const cost = parseEuro(costText);
  const per = costPerVisitor(cost, d);
  const sinceMs = d.since * 1000;
  const from = sameDay(sinceMs, now) ? hhmm(d.since) : `${new Date(sinceMs).toLocaleDateString("ro-RO", { day: "numeric", month: "long" })}, ${hhmm(d.since)}`;

  return (
    <main className="rp flex-1 bg-polar px-4 py-8 text-graphite sm:px-8">
      <Toolbar />
      <article className="rp-sheet mt-6" aria-labelledby="rp-titlu">
        <header className="flex items-start justify-between gap-6 border-b border-o-line pb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-color-black.svg" alt="VISUALIZE" className="h-7 w-auto" />
          <div className="text-right">
            <p className="text-14 font-semibold">Raport pentru sponsor</p>
            <p className="text-12 text-o-text-2 first-letter:uppercase">{day(now)}</p>
          </div>
        </header>

        <section className="mt-8">
          <h1 id="rp-titlu" className="text-32 font-semibold tracking-[-0.02em]">
            {name}
          </h1>
          <p className="mt-2 text-14 text-o-text-2">
            De la <b className="font-semibold text-graphite">{from}</b> până la <b className="font-semibold text-graphite">{clock(now)}</b>
            <span className="mx-2 text-o-text-3">·</span>
            cifre la ora {new Date(now).toLocaleTimeString("ro-RO")}
            {!fresh && (
              <>
                <span className="mx-2 text-o-text-3">·</span>
                ultimele date de la {hhmm(ev.ts)}
              </>
            )}
          </p>
        </section>

        <section className="mt-8" aria-labelledby="rp-palnia">
          <h2 id="rp-palnia" className="text-14 font-semibold">
            Pâlnia standului
          </h2>
          <Funnel d={d} />
        </section>

        <section className="rp-facts mt-8" aria-label="Cifrele standului">
          <Fact label="Timp mediu la stand" value={dwell.value} unit={dwell.unit} note="pentru cei care s-au oprit sau au intrat" />
          <Fact label="Rata de oprire" value={pct(d.stop_rate)} note={`${num(d.stopped)} din ${num(d.passersby)} trecători`} />
          <Fact label="Rata de intrare" value={pct(d.enter_rate)} note={`${num(d.entered)} din ${num(d.stopped)} opriți`} />
          <Fact label="Vârful de trafic" value={top.value} note={top.note} />
        </section>

        {per && cost != null && (per.stopped != null || per.entered != null) && (
          <section className="rp-facts rp-cost mt-4" aria-label="Costul pe vizitator">
            <Fact label="Costul standului" value={formatEuro(cost, Number.isInteger(cost) ? 0 : 2)} note="scris de organizator" />
            {per.stopped != null && <Fact label="Cost pe vizitator oprit" value={formatEuro(per.stopped)} note={`${num(d.stopped)} vizitatori opriți`} />}
            {per.entered != null && <Fact label="Cost pe vizitator intrat" value={formatEuro(per.entered)} note={`${num(d.entered)} vizitatori intrați`} />}
          </section>
        )}

        <footer className="mt-8 border-t border-o-line pt-6 text-12 leading-[1.55] text-o-text-2">
          <p>
            Trecător = un om care a trecut prin fața standului, pe culoar. Oprire = cel puțin 4 secunde în fața standului, aproape pe loc.
            Intrare = cel puțin 2 secunde în stand. Timpul mediu = timpul în fața standului și în stand, pentru cei care s-au oprit sau au intrat.
          </p>
          <p className="mt-2">
            Numărare anonimă, din camerele festivalului: fără recunoaștere facială și fără imagini salvate. În grupuri strânse unii oameni
            nu se văd, deci cifrele sunt mai degrabă minime.
          </p>
          <p className="mt-4 font-medium text-graphite">VISUALIZE · raport generat automat</p>
        </footer>
      </article>
    </main>
  );
}

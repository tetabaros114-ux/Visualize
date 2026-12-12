"use client";

import { useState } from "react";
import IntervalChart from "@/components/IntervalChart";
import RoleBar from "@/components/RoleBar";
import { eventsOf, isFresh, useCameras, useEngine, useNow, type BoothBucket, type BoothData } from "@/lib/engine";

type Stage = "passersby" | "stopped" | "entered";

const STAGES: { key: Stage; label: string; chart: string }[] = [
  { key: "passersby", label: "Trecători", chart: "Trecători" },
  { key: "stopped", label: "S-au oprit", chart: "Opriri" },
  { key: "entered", label: "Au intrat în stand", chart: "Intrări" },
];

/* Fraza „Ce vezi aici” din bara de sus (RoleBar), aceeași cu și fără date. */
const WHAT_YOU_SEE =
  "Raportul standului: câți au trecut pe culoar, câți s-au oprit în față, câți au intrat și cât au stat, pe intervale. Doar cifre agregate, fără imagini cu oamenii.";

const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)}%`);

function formatDwell(s: number | null) {
  if (s == null) return "–";
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return r ? `${m} min ${r} s` : `${m} min`;
}

const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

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

function Tile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-[20px] bg-white p-5">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-3xl font-semibold">{value}</div>
      {note && <div className="mt-1 text-xs text-muted">{note}</div>}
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
        <main className="mx-auto w-full max-w-6xl px-6 py-10">
          <h1 className="text-3xl font-semibold">Raportul standului</h1>
          <p className="mt-6 rounded-[20px] bg-white p-8 text-center text-muted" role="status">
            {connected ? "Nimic de raportat încă: camera standului nu trimite date." : "Se încarcă…"}
          </p>
        </main>
      </>
    );
  }

  const buckets: BoothBucket[] = (gran === "1m" ? d.history_1m : d.history) ?? [];
  const size = gran === "1m" ? 60 : d.interval_s;
  const st = STAGES.find((s) => s.key === stage)!;
  const fresh = isFresh(ev.ts, now);

  return (
    <>
      <RoleBar current="sponsor" whatYouSee={WHAT_YOU_SEE} />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-electric">Raport pentru sponsor</p>
            <h1 className="mt-1 text-3xl font-semibold">{name}</h1>
            <p className="mt-1 text-sm text-muted">
              Live, de la {hhmm(d.since)} · {fresh ? "actualizat acum" : "fără date recente"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            {booths.length > 1 &&
              booths.map((b) => (
                <button
                  key={b.camera_id}
                  onClick={() => setPicked(b.camera_id)}
                  className={`rounded-full px-4 py-2 text-sm ${b.camera_id === ev.camera_id ? "bg-graphite text-white" : "bg-white"}`}
                >
                  {cameras.find((c) => c.id === b.camera_id)?.public_name ?? b.camera_id}
                </button>
              ))}
            <button onClick={() => exportCsv(name, d)} className="rounded-full bg-electric px-4 py-2 text-sm font-semibold text-white">
              Exportă raportul (CSV)
            </button>
            <button onClick={() => window.print()} className="rounded-full bg-white px-4 py-2 text-sm font-semibold">
              Printează
            </button>
          </div>
        </header>

        <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-[20px] bg-white p-6">
            <h2 className="font-semibold">Pâlnia standului</h2>
            <p className="text-sm text-muted">Alege o treaptă ca s-o vezi pe intervale.</p>
            <ol className="mt-5 flex flex-col gap-4">
              {STAGES.map((s, i) => {
                const v = d[s.key];
                const w = d.passersby ? (v / d.passersby) * 100 : 0;
                const rate = i === 1 ? `${pct(d.stop_rate)} din trecători` : i === 2 ? `${pct(d.enter_rate)} din cei opriți` : "100%";
                return (
                  <li key={s.key}>
                    <button
                      onClick={() => setStage(s.key)}
                      aria-pressed={stage === s.key}
                      className={`w-full rounded-2xl p-3 text-left transition-colors ${stage === s.key ? "bg-polar ring-2 ring-electric" : "hover:bg-polar"}`}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{s.label}</span>
                        <span className="text-sm text-muted">{rate}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-7 flex-1 rounded-[4px] bg-glacier/60">
                          <div className="h-full rounded-[4px] bg-electric transition-[width] duration-500" style={{ width: `${Math.max(w, v ? 1.5 : 0)}%` }} />
                        </div>
                        <span className="w-14 text-right text-2xl font-semibold">{v}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="grid grid-cols-2 content-start gap-4">
            <div className="col-span-2">
              <Tile label="Timp mediu la stand" value={formatDwell(d.avg_dwell_s)} note="pentru cei care s-au oprit sau au intrat" />
            </div>
            <Tile label="Acum în fața standului" value={d.in_front} />
            <Tile label="Acum în stand" value={d.inside} />
          </div>
        </section>

        <section className="rounded-[20px] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">
              {st.chart} {gran === "1m" ? "pe minut" : "pe intervale de 15 minute"}
            </h2>
            <div className="flex rounded-full bg-polar p-1 text-sm print:hidden" role="group" aria-label="Mărimea intervalului">
              {(["1m", "15m"] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => setGran(g)}
                  aria-pressed={gran === g}
                  className={`rounded-full px-3 py-1 ${gran === g ? "bg-white font-semibold shadow-sm" : "text-muted"}`}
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

        <p className="text-xs text-muted">
          Oprire = cel puțin 4 secunde în fața standului, aproape pe loc. Intrare = cel puțin 2 secunde în stand. Oamenii sunt
          numărați anonim, fără fețe și fără imagini salvate. În grupuri strânse o parte dintre oameni nu se văd, deci cifrele
          sunt mai degrabă minime.
        </p>
      </main>
    </>
  );
}

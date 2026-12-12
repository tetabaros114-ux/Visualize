"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Info, WifiOff, type Icon } from "@/components/icons";
import { useHistoryEst as useHistory } from "@/lib/estimate";
import { bucketize, deltaAgo, seriesOf, trimEmptyStart } from "@/lib/history";
import { anim, formatDensity, useOrg, type Zone } from "@/lib/org";
import BarChart from "./BarChart";
import { BigNum, InfoButton, LevelText, SEP, Seg } from "./bits";

/* Cardurile cu cifre (șablonul comun din ghidul lui Flo: antet de 32 px → cifra → subsolul de un
   rând), pastila de variație și graficul pe intervale. */

/** Pastila de variație: neutră, săgeata spune direcția. Nu apare fără o valoare de comparat. */
export function DeltaPill({ d, fmt }: { d: number | null; fmt: (v: number) => string }) {
  if (d == null || !Number.isFinite(d)) return null;
  const txt = fmt(Math.abs(d));
  if (/^0([,.]0+)?( |$)/.test(txt)) return <span className="pill np">fără schimbare</span>;
  return (
    <span className="pill">
      {d > 0 ? <ArrowUp size={12} strokeWidth={2.4} /> : <ArrowDown size={12} strokeWidth={2.4} />}
      {txt}
    </span>
  );
}

export function Kpi({
  i,
  icon: I,
  label,
  info,
  value,
  ge,
  unit,
  pill,
  foot,
}: {
  i: number;
  icon: Icon;
  label: string;
  info: string;
  value: string | null;
  ge?: boolean;
  unit?: string;
  pill?: React.ReactNode;
  foot: React.ReactNode;
}) {
  return (
    <div className="card kpi" {...anim(i)}>
      <div className="hd">
        <span className="kpi-ic" aria-hidden>
          <I size={15} strokeWidth={2} />
        </span>
        <span className="hd-t" style={{ overflow: "visible" }}>
          {label}
        </span>
        <span style={{ marginLeft: "auto", display: "inline-flex" }}>
          <InfoButton text={info} label={label} />
        </span>
      </div>
      <div className="kpi-b">
        <div className="kpi-v">
          {value == null ? <span className="big t3">–</span> : <BigNum value={value} ge={ge} unit={unit} delay={i * 55 + 250} />}
          {pill}
        </div>
        <div className="kpi-f">{foot}</div>
      </div>
    </div>
  );
}

/** Fără conexiune cu engine-ul (după câteva secunde fără date). */
export function ConnNote() {
  const { connected } = useOrg(1000);
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), 4000);
    return () => clearTimeout(t);
  }, []);
  if (connected || !late) return null;
  return (
    <div className="banner" role="status">
      <span className="sq grey lg" aria-hidden>
        <WifiOff size={18} strokeWidth={2} />
      </span>
      <div className="sp">
        <div className="nt-h">Fără conexiune</div>
        <div className="nt-t">Nu primim date de la sistem</div>
        <div className="nt-b">Reîncercăm singuri. Cifrele de mai jos sunt ultimele primite.</div>
      </div>
    </div>
  );
}

/* ---------- mini-graficul din colțul cardului de zonă ---------- */
function Mini({ vals }: { vals: (number | null)[] }) {
  const max = Math.max(...vals.map((v) => v ?? 0), 1e-6);
  return (
    <div className="mini" aria-hidden>
      {vals.map((v, i) => (
        <i key={i} style={{ height: `${v == null ? 0 : Math.max(8, (v / max) * 100)}%`, "--i": i } as React.CSSProperties} />
      ))}
    </div>
  );
}

const zoneField = (z: Zone) => (z.type === "crowd" ? "density" : z.unit === "min" ? "est_wait_min" : "people") as "density" | "est_wait_min" | "people";
export const zoneFmt = (z: Zone) => (z.type === "crowd" ? formatDensity : (v: number) => String(Math.round(v)) + (z.unit === "min" ? " min" : ""));

/** Cardul unei zone urmărite (mulțime sau coadă). */
export function ZoneCard({ z, i }: { z: Zone; i: number }) {
  const h = useHistory().data;
  const pts = seriesOf(h, z.camera_id, z.zone_id);
  const field = zoneField(z);
  const mini = bucketize(pts, field, 1, 8);
  const d = deltaAgo(pts, field, 10);
  const extra =
    z.type === "crowd"
      ? `${z.crowd!.people} oameni văzuți`
      : z.unit === "min"
        ? `${z.queue!.rate_source === "default" ? "estimat · " : ""}${z.queue!.at_least ? "cel puțin " : ""}${z.queue!.people} oameni la coadă`
        : "fără timp estimat";
  return (
    <div className="card zc" {...anim(i)}>
      <div className="hd">
        <span className="hd-t b" title={`${z.name} · ${z.cam}`}>
          {z.short}
        </span>
        {mini && <Mini vals={mini.vals} />}
      </div>
      <div className="kpi-b">
        <div className="kpi-v">
          <BigNum value={z.value} ge={z.ge} unit={z.unit} delay={i * 55 + 250} />
          <DeltaPill d={d} fmt={zoneFmt(z)} />
        </div>
        <div className="kpi-f">
          {z.level && (
            <>
              <LevelText level={z.level} wait={z.type === "queue"} />
              {SEP}
            </>
          )}
          <span className="tx">{extra}</span>
        </div>
      </div>
    </div>
  );
}

/* ---------- graficul mare: densitatea unei zone pe intervale ---------- */
export type Range = "15" | "30" | "60" | "day";
export const RANGES: { id: Range; label: string }[] = [
  { id: "15", label: "15 min" },
  { id: "30", label: "30 min" },
  { id: "60", label: "1 oră" },
  { id: "day", label: "Azi" },
];

const hhmm = (t: number) => new Date(t * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

function niceScale(max: number) {
  const steps = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];
  const step = steps.find((s) => max / s <= 5) ?? 100;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let t = 0; t <= top + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
  return { top, ticks };
}

/** Scala graficului de densitate: aproape de praguri, scala întreagă (0–10, cu pragurile);
 *  altfel scala după valori (pragurile ar strivi barele la sol). */
export function densityScale(maxV: number, yellow: number) {
  const near = maxV >= yellow * 0.5;
  if (!near) return { near, ...niceScale(maxV * 1.25) };
  const top = Math.max(10, Math.ceil((maxV * 1.2) / 2) * 2);
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += 2) ticks.push(t);
  return { near, top, ticks };
}

/** Barele pe intervale pentru o serie: 15 bare, de 1, 2 sau 4 minute (sau cât iese din ziua de azi). */
export function useBars(z: Zone | undefined, field: "density" | "est_wait_min" | "people", range: Range, count = 15) {
  const day = range === "day";
  const h = useHistory(day).data;
  if (!z) return null;
  let pts = seriesOf(h, z.camera_id, z.zone_id);
  if (day) pts = trimEmptyStart(pts);
  if (!pts?.length) return null;
  const minutes = day ? pts.length : Number(range);
  const size = Math.max(1, Math.ceil(minutes / count));
  const b = bucketize(pts.slice(-minutes), field, size, count);
  if (!b) return null;
  return { ...b, labels: b.starts.map(hhmm), titles: b.starts.map((t) => (size === 1 ? hhmm(t) : `${hhmm(t)}–${hhmm(t + size * 60)}`)) };
}

export function DensityChartCard({ zones, i }: { zones: Zone[]; i: number }) {
  const crowd = zones.filter((z) => z.type === "crowd").sort((a, b) => b.num - a.num);
  const [picked, setPicked] = useState<string | null>(null);
  const [range, setRange] = useState<Range>("30");
  const [open, setOpen] = useState(false);
  const z = crowd.find((x) => x.key === picked) ?? crowd[0];
  const bars = useBars(z, "density", range);
  const h = useHistory().data;
  if (!z || !bars) return null;
  const d = deltaAgo(seriesOf(h, z.camera_id, z.zone_id), "density", 10);
  const yellow = z.crowd?.density_yellow ?? 4;
  const red = z.crowd?.density_red ?? 6;
  const sc = densityScale(Math.max(...bars.vals.map((v) => v ?? 0), z.num), yellow);
  const near = sc.near;
  return (
    <div className="card cc" {...anim(i)} style={{ flex: "1 1 0", minHeight: 300 }}>
      <div className="cc-h">
        <div className="hd">
          <span className="cc-l" style={{ position: "relative" }}>
            Densitate
            {crowd.length > 1 && (
              <button type="button" className="info-b" aria-label="Alege zona" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                <ChevronsUpDown size={14} strokeWidth={1.75} />
              </button>
            )}
            {open && (
              <span className="pop" style={{ left: 0, right: "auto", width: 240, padding: 8 }}>
                {crowd.map((c) => (
                  <button key={c.key} type="button" className="ac-r" style={{ padding: "8px" }} onClick={() => (setPicked(c.key), setOpen(false))}>
                    {c.name} <span className="t3">· {c.cam}</span>
                  </button>
                ))}
              </span>
            )}
          </span>
          <span className="t3 fw5 s13 cc-z">
            {z.name}
            {SEP}
            {z.cam}
          </span>
          <span className="sp" />
          <Seg label="Intervalul" value={range} onChange={setRange} items={RANGES} />
        </div>
        <div className="cc-v">
          <BigNum value={z.value} ge={z.ge} unit="oameni/m²" cls="v" />
          <DeltaPill d={d} fmt={formatDensity} />
          {d != null && <span className="t3 s12">față de acum 10 min</span>}
          {!near && (
            <span className="t3 s12" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Info size={12} strokeWidth={2} /> sub pragul de {yellow} oameni/m²
            </span>
          )}
        </div>
      </div>
      <BarChart
        vals={bars.vals}
        labels={bars.labels}
        yMax={sc.top}
        yTicks={sc.ticks}
        ths={near ? [[yellow, "y"], [red, "r"]] : []}
        every={2}
        gap={16}
        fmt={formatDensity}
        unit="oameni/m²"
        ge={z.ge}
        tipTitle={(k) => `${bars.titles[k]} · ${z.name}`}
      />
    </div>
  );
}

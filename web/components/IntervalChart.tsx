"use client";

import { useState } from "react";

export type Bar = { start: number; value: number };

const W = 760;
const H = 240;
const PAD = { top: 16, right: 12, bottom: 28, left: 40 };

const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v) ?? v;
}

/** Bare verticale pe intervale, o singură serie (culoarea accent), cu tooltip la hover și tabel. */
export default function IntervalChart({ bars, size, label }: { bars: Bar[]; size: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const n = Math.max(bars.length, 6); // puține intervale: bare de lățime rezonabilă, aliniate la stânga
  const slot = iw / n;
  const bw = Math.max(2, Math.min(56, slot - 2)); // 2 px spațiu între bare
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  const labelEvery = Math.ceil(bars.length / 8);
  const range = (b: Bar) => `${hhmm(b.start)}–${hhmm(b.start + size)}`;

  return (
    <figure className="flex flex-col gap-3">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`${label} pe intervale`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--axis)" : "var(--line)"} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="12" fill="var(--muted)" className="tabular-nums">
                {Number.isInteger(t) ? t : t.toFixed(1)}
              </text>
            </g>
          ))}
          {bars.map((b, i) => {
            const x = PAD.left + i * slot + (slot - bw) / 2;
            const top = y(b.value);
            const h = PAD.top + ih - top;
            const r = Math.min(4, h, bw / 2);
            return (
              <g key={b.start}>
                {h > 0 && (
                  <path
                    d={`M${x},${PAD.top + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${PAD.top + ih} Z`}
                    fill="var(--electric)"
                    opacity={hover == null || hover === i ? 1 : 0.45}
                  />
                )}
                {i % labelEvery === 0 && (
                  <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--muted)">
                    {hhmm(b.start)}
                  </text>
                )}
                {/* țintă de hover: toată coloana, mai mare decât bara */}
                <rect
                  x={PAD.left + i * slot}
                  y={PAD.top}
                  width={slot}
                  height={ih}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                />
              </g>
            );
          })}
        </svg>
        {hover != null && bars[hover] && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-xl bg-graphite px-3 py-2 text-sm text-white shadow-lg"
            style={{
              left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%`,
              top: `${(y(bars[hover].value) / H) * 100}%`,
            }}
          >
            <div className="text-xs text-white/70">{range(bars[hover])}</div>
            <div className="font-semibold">
              {bars[hover].value} {label.toLowerCase()}
            </div>
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Vezi tabelul</summary>
        <table className="mt-2 w-full max-w-sm tabular-nums">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">Interval</th>
              <th className="py-1 text-right font-medium">{label}</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.start} className="border-t border-line">
                <td className="py-1">{range(b)}</td>
                <td className="py-1 text-right">{b.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

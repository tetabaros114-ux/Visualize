"use client";

import { useEffect, useRef, useState } from "react";
import { useNow } from "@/lib/engine";

/* Graficul pe intervale (redesign 12 dec): bare graphite, fără grilă, doar linia de bază și valoarea
   maximă; pe axa timpului doar câteva ore. Intervalul în curs (încă neterminat) e mai deschis. La hover:
   bara aleasă rămâne plină, celelalte se estompează, iar eticheta arată intervalul și valoarea.
   Tabelul de dedesubt are aceleași cifre (accesibilitate). */

export type Bar = { start: number; value: number };

const H = 180; // înălțimea, în px reali: viewBox-ul urmează lățimea containerului, ca textul să rămână 12 px
const PAD = { top: 24, right: 8, bottom: 28, left: 8 };

const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v) ?? v;
}

export default function IntervalChart({ bars, size, label }: { bars: Bar[]; size: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const now = useNow(5000);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(760);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const max = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const n = Math.max(bars.length, 12); // puține intervale: bare de lățime rezonabilă, aliniate la stânga
  const slot = iw / n;
  const bw = Math.max(2, Math.min(32, slot * 0.6));
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const range = (b: Bar) => `${hhmm(b.start)}–${hhmm(b.start + size)}`;
  const partial = (b: Bar) => now > 0 && b.start + size > now / 1000;
  // pe axa timpului: primul, ultimul și câteva între ele
  const every = Math.max(1, Math.ceil(bars.length / Math.max(2, Math.floor(W / 120))));
  const showLabel = (i: number) => i === 0 || i === bars.length - 1 || (i % every === 0 && bars.length - 1 - i >= every / 2);

  return (
    <figure className="flex flex-col gap-4">
      <div ref={box} className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block h-auto w-full overflow-visible" role="img" aria-label={`${label}, pe intervale`}>
          {/* valoarea maximă a axei, discret, sus */}
          <text x={PAD.left} y={12} fontSize="12" fill="var(--muted)" className="tabular-nums">
            {max}
          </text>
          <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top} y2={PAD.top} stroke="rgb(0 0 0 / 0.06)" strokeDasharray="2 4" />
          {bars.map((b, i) => {
            const x = PAD.left + i * slot + (slot - bw) / 2;
            const top = y(b.value);
            const h = PAD.top + ih - top;
            const r = Math.min(4, h, bw / 2);
            const dim = hover != null && hover !== i;
            const live = partial(b);
            return (
              <g key={b.start}>
                {h > 0 && (
                  <path
                    d={`M${x},${PAD.top + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${PAD.top + ih} Z`}
                    fill="var(--graphite)"
                    opacity={live ? 0.2 : dim ? 0.25 : 0.88}
                    className="transition-opacity duration-200 ease-out"
                  />
                )}
                {showLabel(i) && (
                  <text x={x + bw / 2} y={H - 6} textAnchor={i === 0 ? "start" : i === bars.length - 1 ? "end" : "middle"} fontSize="12" fill="var(--muted)" className="tabular-nums">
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
          <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top + ih} y2={PAD.top + ih} stroke="var(--axis)" />
        </svg>
        {hover != null && bars[hover] && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-graphite px-3 py-2 text-white shadow-[0_4px_12px_rgba(0,0,0,0.12)]"
            style={{
              left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%`,
              top: `calc(${(y(bars[hover].value) / H) * 100}% - 8px)`,
            }}
          >
            <div className="text-12 text-fg-2">
              {range(bars[hover])}
              {partial(bars[hover]) ? " · în curs" : ""}
            </div>
            <div className="text-14 font-semibold tabular-nums">
              {bars[hover].value.toLocaleString("ro-RO")} {label.toLowerCase()}
            </div>
          </div>
        )}
      </div>
      <details className="text-14 print:hidden">
        <summary className="cursor-pointer text-muted hover:text-graphite">Vezi tabelul</summary>
        <table className="mt-2 w-full max-w-sm tabular-nums">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-semibold">Interval</th>
              <th className="py-1 text-right font-semibold">{label}</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.start} className="border-t border-hair-l">
                <td className="py-1">
                  {range(b)}
                  {partial(b) ? " (în curs)" : ""}
                </td>
                <td className="py-1 text-right">{b.value.toLocaleString("ro-RO")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

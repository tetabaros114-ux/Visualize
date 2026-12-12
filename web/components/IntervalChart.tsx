"use client";

import { useEffect, useRef, useState } from "react";
import { useNow } from "@/lib/engine";

/* Graficul pe intervale, cu barele din machetele lui Flo (design v3): corp gri deschis cu capac Electric
   Blue de 3 px; bara aleasă (hover, altfel ultima completă) în degrade Electric → Arctic. Fără grilă,
   doar linia de bază și valoarea maximă; pe axa timpului doar câteva ore. Intervalul în curs (încă
   neterminat) e mai deschis. Tabelul de dedesubt are aceleași cifre (accesibilitate). */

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
  // bara în degrade: cea de sub mouse, altfel ultima terminată
  const lastDone = bars.findLastIndex((b) => !partial(b));
  const active = hover ?? (lastDone >= 0 ? lastDone : bars.length - 1);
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
          <defs>
            <linearGradient id="vz-bar-act" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--electric)" />
              <stop offset="1" stopColor="var(--arctic)" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          {bars.map((b, i) => {
            const x = PAD.left + i * slot + (slot - bw) / 2;
            const top = y(b.value);
            const h = PAD.top + ih - top;
            const r = Math.min(4, h, bw / 2);
            const live = partial(b);
            const act = i === active;
            return (
              <g key={b.start} opacity={live && !act ? 0.55 : 1}>
                {h > 0 && (
                  <path
                    d={`M${x},${PAD.top + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${PAD.top + ih} Z`}
                    fill={act ? "url(#vz-bar-act)" : "var(--o-bar)"}
                  />
                )}
                {h > 0 && <rect x={x} y={top} width={bw} height={Math.min(3, h)} rx={1.5} fill="var(--electric)" />}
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
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl border border-o-line bg-white px-4 py-2 text-graphite shadow-[0_8px_24px_rgba(29,29,31,0.1),0_2px_4px_rgba(29,29,31,0.05)]"
            style={{
              left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%`,
              top: `calc(${(y(bars[hover].value) / H) * 100}% - 8px)`,
            }}
          >
            <div className="text-12 text-o-text-2">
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

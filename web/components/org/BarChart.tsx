"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "@/components/icons";
import { Dot } from "./bits";
import Odo from "./Odo";

/* Graficul din machetele lui Flo: bare gri deschis cu capac de 3 px Electric Blue; bara aleasă are
   gradientul Electric → Arctic → Glacier, linie punctată și punct Graphite; eticheta e un card alb
   care alunecă la bară, iar valoarea se derulează. Pragurile (4 și 6 oameni/m²) sunt linii punctate,
   cu punctul de stare pe axă. Barele cresc din 0 la prima afișare. */

export type BarChartProps = {
  vals: (number | null)[];
  labels: string[]; // eticheta fiecărei bare (ora)
  yMax: number;
  yTicks: number[];
  ths?: [number, "y" | "r"][];
  gap?: number;
  every?: number; // o etichetă pe axa timpului la atâtea bare
  fmt: (v: number) => string;
  unit: string;
  ge?: boolean; // „≥” în etichetă (valorile sunt minime)
  tipTitle: (i: number) => string;
  minHeight?: number;
};

export default function BarChart({ vals, labels, yMax, yTicks, ths = [], gap = 16, every = 1, fmt, unit, ge = false, tipTitle, minHeight = 160 }: BarChartProps) {
  const plot = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [ph, setPh] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setW(el.clientWidth);
      setPh(el.clientHeight);
    });
    ro.observe(el);
    const t = setTimeout(() => setGrown(true), 2000);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, []);

  const n = vals.length;
  const lastI = vals.findLastIndex((v) => v != null);
  const act = hover ?? lastI;
  const W = Math.max(0, w - 16);
  const bw = n ? (W - (n - 1) * gap) / n : 0;
  const cx = (i: number) => 8 + i * (bw + gap) + bw / 2;
  const pct = (v: number) => Math.max(0, Math.min(100, (v / yMax) * 100));
  const tick = (t: number) => (Number.isInteger(t) ? String(t) : String(t).replace(".", ","));

  const v = act >= 0 ? vals[act] : null;
  const prev = act > 0 ? vals.slice(0, act).findLast((x) => x != null) : undefined;
  const delta = v != null && prev != null ? v - prev : null;
  // eticheta stă deasupra barei; dacă bara e prea sus (n-ar încăpea), stă lângă ea
  const side = v != null && (1 - pct(v) / 100) * ph < 72;
  const nearLeft = cx(act) < 200;
  // pe ecrane înguste rărim etichetele orelor (o oră „16:22” are nevoie de ~44 px)
  const ev = bw + gap > 0 ? Math.max(every, Math.ceil(44 / (bw + gap))) : every;
  // deasupra barei, eticheta e centrată; lângă margini se aliniază spre interior, ca să nu iasă din card
  const edge = side ? "" : cx(act) > w - 130 ? "er" : cx(act) < 130 ? "el" : "";

  return (
    <div className="chart" style={{ minHeight }}>
      <div className="ch-y" aria-hidden>
        {yTicks.map((t) => {
          const th = ths.find((x) => x[0] === t);
          return (
            <span key={t} style={{ bottom: `${pct(t)}%` }} className={th ? "th" : ""}>
              {th && <Dot tone={th[1] === "y" ? "yellow" : "red"} />}
              {tick(t)}
            </span>
          );
        })}
      </div>
      <div className="ch-plot" ref={plot} onMouseLeave={() => setHover(null)}>
        {yTicks.map((t) => (
          <div key={t} className="ch-grid" style={{ bottom: `${pct(t)}%` }} />
        ))}
        {ths.map(([t]) => (
          <div key={`th${t}`} className="ch-th" style={{ bottom: `${pct(t)}%` }} />
        ))}
        <div className="ch-bars" style={{ gap }} role="img" aria-label={`${unit}, ultimele ${n} intervale`}>
          {vals.map((val, i) => (
            <div
              key={i}
              className={`ch-bar ${i === act && val != null ? "act" : ""} ${grown ? "" : "grow"}`}
              style={{ "--h": `${val == null ? 0 : Math.max(1.5, pct(val))}%`, "--i": i } as React.CSSProperties}
              onMouseEnter={() => val != null && setHover(i)}
            >
              {val != null && (
                <>
                  <div className="f" />
                  <div className="ln" />
                  <div className="dt" />
                </>
              )}
            </div>
          ))}
        </div>
        {v != null && w > 0 && (
          <div
            className={`tip ${side ? `side ${nearLeft ? "right" : ""}` : edge}`}
            style={side ? { left: cx(act), top: `${100 - pct(v)}%` } : { left: cx(act), bottom: `${pct(v)}%` }}
            aria-live="polite"
          >
            <div className="d">{tipTitle(act)}</div>
            <div className="v">
              {ge && <small>≥</small>}
              <Odo value={fmt(v)} delay={0} />
              <small>{unit}</small>
              {delta != null && !/^0([,.]0+)?$/.test(fmt(Math.abs(delta)).replace(/ min$/, "")) && (
                <span className="pill">
                  {delta > 0 ? <ArrowUp size={12} strokeWidth={2.4} /> : <ArrowDown size={12} strokeWidth={2.4} />}
                  {fmt(Math.abs(delta))}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="ch-xw" aria-hidden>
        <div className="ch-x" style={{ gap }}>
          {labels.map((l, i) => (
            <span key={i}>{i % ev === 0 ? l : ""}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

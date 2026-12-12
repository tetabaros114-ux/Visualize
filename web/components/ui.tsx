"use client";

/* Setul de bază al redesign-ului (12 dec): direcția „produs comercial” aplicată pe identitatea lui Flo.
   - Scara de text: text-12/14/16/20/24/32/48/72; cifrele mari 56–72, weight 600, tabular-nums.
   - Doar două greutăți: font-normal (400) și font-semibold (600).
   - Grila de 8: spații de 8/16/24/32/48/64; între blocuri 24–32.
   - Carduri cu raze de 16–20, butoane cu raza de 12. Electric Blue doar pentru acțiunea principală și LIVE.
   - Culorile de stare doar pentru stări, mereu cu iconiță și cuvânt (StatusPill).
   - Mișcare discretă (200–300 ms, ease-out), oprită la prefers-reduced-motion. */

import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, Minus, TriangleAlert, WifiOff, type Icon } from "@/components/icons";
import { LABEL } from "@/components/styles";

/* Clasele (butoane, carduri, etichete) stau în components/styles.ts: fără "use client", ca să le poată
   folosi și componentele de server. */
export * from "@/components/styles";

/* ---------- stări ---------- */

export type Tone = "good" | "warning" | "critical" | "info";
const TONE_BG: Record<Tone, string> = { good: "bg-good", warning: "bg-warning", critical: "bg-critical", info: "bg-info" };
const TONE_ICON: Record<Tone, Icon> = { good: Check, warning: CircleAlert, critical: TriangleAlert, info: Minus };

/** Eticheta de stare: fundalul în culoarea stării, iconiță + cuvânt, text graphite (merge pe light și pe dark). */
export function StatusPill({ tone, label, size = "md" }: { tone: Tone; label: string; size?: "sm" | "md" }) {
  const I = TONE_ICON[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full font-semibold text-graphite ${TONE_BG[tone]} ${
        size === "sm" ? "h-6 px-2 text-12" : "h-7 px-2.5 text-14"
      }`}
    >
      <I size={size === "sm" ? 14 : 16} strokeWidth={2} />
      {label}
    </span>
  );
}

/** LIVE: iconița VISUALIZE (originalul color) care pulsează + cuvântul. Fără date: gri, fără puls. */
export function LiveBadge({ live, dark = false, label }: { live: boolean; dark?: boolean; label?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${LABEL} ${dark ? "text-polar" : "text-graphite"}`}>
      {live ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/brand/icon-color.svg" alt="" className="h-3.5 w-auto motion-safe:animate-live" />
      ) : (
        <Minus size={14} strokeWidth={2} className={dark ? "text-fg-3" : "text-info-ink"} />
      )}
      <span className={live ? "" : dark ? "text-fg-2" : "text-muted"}>{label ?? (live ? "Live" : "Fără date recente")}</span>
    </span>
  );
}

/** Bloc gri care ține locul conținutului cât se încarcă. */
export function Skeleton({ className = "", dark = false }: { className?: string; dark?: boolean }) {
  return <span aria-hidden className={`block rounded-lg motion-safe:animate-pulse ${dark ? "bg-white/[0.06]" : "bg-black/[0.06]"} ${className}`} />;
}

/** Starea goală sau liniștită: iconița-față a lui Flo + un titlu scurt + o frază. Nu pe ecranele cu alerte critice. */
export function EmptyState({ title, text, dark = false, compact = false }: { title: string; text?: React.ReactNode; dark?: boolean; compact?: boolean }) {
  return (
    <div role="status" className={`flex items-start gap-4 ${compact ? "" : "py-2"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/face-color.svg" alt="" className={`${compact ? "w-10" : "w-12"} h-auto shrink-0`} />
      <div>
        <p className={`text-16 font-semibold ${dark ? "text-polar" : "text-graphite"}`}>{title}</p>
        {text && <p className={`mt-1 text-14 ${dark ? "text-fg-2" : "text-muted"}`}>{text}</p>}
      </div>
    </div>
  );
}

/** Se încarcă: iconița VISUALIZE care pulsează + textul. */
export function Loading({ text = "Se conectează la sistem…", dark = false }: { text?: string; dark?: boolean }) {
  return (
    <p role="status" className={`inline-flex items-center gap-2 text-14 ${dark ? "text-fg-2" : "text-muted"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/icon-color.svg" alt="" className="h-4 w-auto motion-safe:animate-live" />
      {text}
    </p>
  );
}

/** Eroare de conexiune la engine. */
export function ConnectionError({ dark = false, text = "Reîncercăm automat. Datele apar imediat ce sistemul răspunde." }: { dark?: boolean; text?: string }) {
  return (
    <div role="alert" className="flex items-start gap-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-critical text-graphite">
        <WifiOff size={20} />
      </span>
      <div>
        <p className={`text-16 font-semibold ${dark ? "text-polar" : "text-graphite"}`}>Fără conexiune la sistem</p>
        <p className={`mt-1 text-14 ${dark ? "text-fg-2" : "text-muted"}`}>{text}</p>
      </div>
    </div>
  );
}

/* ---------- cifre ---------- */

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** O cifră care trece animat (250 ms, ease-out) de la valoarea veche la cea nouă. */
export function AnimatedNumber({
  value,
  decimals = 0,
  className = "",
}: {
  value: number;
  decimals?: number;
  className?: string;
}) {
  const [shown, setShown] = useState(value);
  const current = useRef(value);
  useEffect(() => {
    const from = current.current;
    if (from === value) return;
    let raf = 0;
    if (reduceMotion()) {
      raf = requestAnimationFrame(() => {
        current.current = value;
        setShown(value);
      });
      return () => cancelAnimationFrame(raf);
    }
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 250);
      const v = k < 1 ? from + (value - from) * (1 - (1 - k) ** 3) : value;
      current.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  const text = shown.toLocaleString("ro-RO", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return <span className={`tabular-nums ${className}`}>{text}</span>;
}

/* ---------- brand ---------- */

/** Pattern-ul din Brand Sheets (foaia „white on black”, originalul lui Flo) ca textură discretă, 6%.
 *  Doar pe graphite și doar în zone fără text sau cifre: cine îl folosește îi dă poziția și masca. */
export function BrandPattern({
  className = "",
  size = 720,
  opacity = 0.06,
  style,
}: {
  className?: string;
  size?: number;
  /** între 0,04 și 0,08 (regula lui Flo) */
  opacity?: number;
  style?: React.CSSProperties;
}) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute ${className}`}
      style={{
        backgroundImage: "url(/brand/pattern-white.png)",
        backgroundSize: `${size}px`,
        backgroundRepeat: "repeat",
        opacity: Math.min(0.08, Math.max(0.04, opacity)),
        ...style,
      }}
    />
  );
}

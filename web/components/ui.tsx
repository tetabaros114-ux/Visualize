"use client";

/* Setul de bază al tuturor ecranelor, pe tokenurile designului v3 al lui Flo (design/flo_v3/):
   - Scara de text: text-12/14/16/20/24/32/48/72; cifrele mari weight 600, tabular-nums.
   - Grila de 4/8: spații de 4/8/16/24/32/48/64; între blocuri 16–24.
   - Carduri cu raza 16 (bordura #EAEAEE, umbră fină), butoane cu raza 8. Electric Blue singurul accent.
   - Culorile de stare DOAR în punctul / cercul de stare (.sq, nuanțe stinse), mereu lângă cuvânt.
   - Mișcare discretă, oprită la prefers-reduced-motion. */

import { useEffect, useRef, useState } from "react";
import { Minus, WifiOff } from "@/components/icons";
import { LABEL } from "@/components/styles";

/* Clasele (butoane, carduri, etichete) stau în components/styles.ts: fără "use client", ca să le poată
   folosi și componentele de server. */
export * from "@/components/styles";

/* ---------- stări ---------- */

export type Tone = "good" | "warning" | "critical" | "info";
/** Tonul stării → punctul de stare (.sq, nuanțele stinse din ghidul v3). */
export const TONE_DOT: Record<Tone, "green" | "yellow" | "red" | "grey"> = { good: "green", warning: "yellow", critical: "red", info: "grey" };

/** Eticheta de stare: punctul de stare (singurul loc cu culoare) + cuvântul, pe un fundal neutru care
 *  se potrivește singur pe light și pe dark (din culoarea textului). */
export function StatusPill({ tone, label, size = "md" }: { tone: Tone; label: string; size?: "sm" | "md" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-2 rounded-full bg-[color-mix(in_srgb,currentColor_7%,transparent)] font-semibold ${
        size === "sm" ? "h-6 px-2.5 text-12" : "h-7 px-3 text-14"
      }`}
    >
      <i className={`sq sm ${TONE_DOT[tone]}`} aria-hidden />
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

/** LIVE în stilul platformei (bara de sus a lui Flo): pastilă Glacier deschis, text Electric Blue și un
 *  inel care pulsează în jurul punctului. Fără date: gri, fără inel. */
export function LivePill({ live, label }: { live: boolean; label?: string }) {
  return (
    <span
      role="status"
      className={`inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-12 font-semibold tracking-[0.04em] ${
        live ? "bg-o-tint text-electric" : "bg-polar text-o-text-2"
      }`}
    >
      <span aria-hidden className={`relative size-2 rounded-full ${live ? "bg-electric" : "bg-o-text-3"}`}>
        {live && <span className="absolute -inset-1 rounded-full border-2 border-electric opacity-0 motion-safe:animate-[org-ping_1.8s_var(--o-ease)_infinite]" />}
      </span>
      {label ?? (live ? "LIVE" : "Fără date noi")}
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
      <span className="sq red lg">
        <WifiOff size={18} strokeWidth={2} />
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
      const k = Math.min(1, Math.max(0, (t - t0) / 250)); // ora cadrului poate fi puțin înainte de t0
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

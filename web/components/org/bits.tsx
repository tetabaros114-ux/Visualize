"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Info } from "@/components/icons";
import { SEV_DOT, SEV_WORD, STATUS_WORD, type AlertStatus, type Severity } from "@/lib/alerts";
import { LEVEL_WORD, WAIT_WORD, type Level } from "@/lib/org";
import Odo from "./Odo";

/* Piesele comune ale platformei organizatorului (după machetele lui Flo). */

/* Semnele din cercul de stare: Phosphor Icons (MIT, https://phosphoricons.com), greutatea „bold”,
   aceleași path-uri ca în machete. */
const PHB = {
  excl: "M148,200a20,20,0,1,1-20-20A20,20,0,0,1,148,200Zm-20-40a12,12,0,0,0,12-12V48a12,12,0,0,0-24,0V148A12,12,0,0,0,128,160Z",
  info: "M108,84a16,16,0,1,1,16,16A16,16,0,0,1,108,84Zm128,44A108,108,0,1,1,128,20,108.12,108.12,0,0,1,236,128Zm-24,0a84,84,0,1,0-84,84A84.09,84.09,0,0,0,212,128Zm-72,36.68V132a20,20,0,0,0-20-20,12,12,0,0,0-4,23.32V168a20,20,0,0,0,20,20,12,12,0,0,0,4-23.32Z",
  check: "M232.49,80.49l-128,128a12,12,0,0,1-17,0l-56-56a12,12,0,1,1,17-17L96,183,215.51,63.51a12,12,0,0,1,17,17Z",
};
function Ph({ d, size }: { d: string; size: number }) {
  return (
    <svg viewBox="0 0 256 256" width={size} height={size} fill="currentColor" aria-hidden style={{ flex: "none", display: "block" }}>
      <path d={d} />
    </svg>
  );
}

const LEVEL_DOT: Record<Level, "green" | "yellow" | "red"> = { green: "green", yellow: "yellow", red: "red" };

/** Punctul de stare de 8 px. */
export function Dot({ tone }: { tone: "red" | "yellow" | "green" | "grey" }) {
  return <i className={`sq sm ${tone}`} aria-hidden />;
}

/** Cercul de stare cu semnul după gravitate (! la Critic și Atenție, i la Info, ✓ la Rezolvat). */
export function SevTile({ sev, lg = false, done = false, ping = false }: { sev: Severity; lg?: boolean; done?: boolean; ping?: boolean }) {
  const tone = done ? "green" : SEV_DOT[sev];
  const d = done ? PHB.check : sev === "info" ? PHB.info : PHB.excl;
  return (
    <span className={`sq ${tone} ${lg ? "lg" : ""} ${ping ? "ping" : ""}`} aria-hidden>
      <Ph d={d} size={lg ? 20 : 16} />
    </span>
  );
}

/** Gravitatea: punct + cuvânt. */
export function SevText({ sev }: { sev: Severity }) {
  return (
    <span className="lv">
      <Dot tone={SEV_DOT[sev]} />
      {SEV_WORD[sev]}
    </span>
  );
}

/** Nivelul unei zone: punct + cuvânt (Liber / Aglomerat / Foarte aglomerat, sau Rapid / Moderat / Lung). */
export function LevelText({ level, wait = false }: { level: Level; wait?: boolean }) {
  return (
    <span className="lvt">
      <Dot tone={LEVEL_DOT[level]} />
      {(wait ? WAIT_WORD : LEVEL_WORD)[level]}
    </span>
  );
}

/** Starea alertei, ca etichetă mică. */
export function StatusChip({ status }: { status: AlertStatus }) {
  if (status === "resolved")
    return (
      <span className="chip">
        <Dot tone="green" />
        Rezolvat
      </span>
    );
  return (
    <span className={`chip ${status === "new" ? "new" : ""}`}>
      <i />
      {STATUS_WORD[status]}
    </span>
  );
}

export const SEP = <span className="dotsep">·</span>;

/** Butoanele segmentate. */
export function Seg<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { id: T; label: React.ReactNode; disabled?: boolean; title?: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          role="radio"
          aria-checked={it.id === value}
          disabled={it.disabled}
          title={it.title}
          onClick={() => onChange(it.id)}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** „ⓘ”: explicația unei cifre, la apăsare (Esc sau click în afară o închid). */
export function InfoButton({ text, label, align = "right" }: { text: string; label: string; align?: "left" | "right" }) {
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
    <span ref={box} style={{ position: "relative", display: "inline-flex" }}>
      <button type="button" className="info-b" aria-label={`Ce înseamnă: ${label}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <Info size={16} strokeWidth={1.75} />
      </button>
      {open && (
        <span id={id} role="note" className={align === "left" ? "pop pl" : "pop"}>
          {text}
        </span>
      )}
    </span>
  );
}

/** Cifra mare a unui card: „≥” gri în fața ei când e un minim, apoi unitatea. */
export function BigNum({ value, ge = false, unit, cls = "big", delay }: { value: string; ge?: boolean; unit?: string; cls?: string; delay?: number }) {
  return (
    <>
      {ge && (
        <span className="ge" title="cel puțin">
          ≥
        </span>
      )}
      <Odo value={value} className={cls} delay={delay} />
      {unit && <span className="unit">{unit}</span>}
    </>
  );
}

/** Avatarul clasic de utilizator (cerc gri cu siluetă albă), ca în machete. */
export function Avatar() {
  const id = useId();
  return (
    <span className="avatar" aria-hidden>
      <svg viewBox="0 0 32 32" width="32" height="32">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#B4B6BE" />
            <stop offset="1" stopColor="#8E9099" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="16" fill={`url(#${id})`} />
        <circle cx="16" cy="12.5" r="5.5" fill="#fff" />
        <path d="M5.6 27.2c1.6-4.6 5.6-7.4 10.4-7.4s8.8 2.8 10.4 7.4A15.9 15.9 0 0 1 16 32a15.9 15.9 0 0 1-10.4-4.8z" fill="#fff" />
      </svg>
    </span>
  );
}

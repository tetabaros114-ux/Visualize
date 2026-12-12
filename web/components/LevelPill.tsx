import type { CrowdData } from "@/lib/engine";

export type Tone = "good" | "warning" | "critical" | "info";
export type Level = { label: string; tone: Tone };

/** Nivelurile de aglomerație (din densitate): mereu iconiță + cuvânt lângă culoare. */
export const CROWD_LEVELS: Record<NonNullable<CrowdData["level"]>, Level> = {
  green: { label: "Liber", tone: "good" },
  yellow: { label: "Aglomerat", tone: "warning" },
  red: { label: "Foarte aglomerat", tone: "critical" },
};

export const NO_DATA: Level = { label: "Fără date recente", tone: "info" };

/* Culoarea de stare e doar fundalul etichetei; textul și iconița sunt graphite (și pe light, și pe dark). */
const TONE_BG: Record<Tone, string> = { good: "bg-good", warning: "bg-warning", critical: "bg-critical", info: "bg-info" };
export const TONE_ICON: Record<Tone, string> = {
  good: "M3 8.5l3 3 7-7",
  warning: "M8 3v6M8 12.5v.5",
  critical: "M4 4l8 8M12 4l-8 8",
  info: "M3 8h10",
};

/** Densitatea pentru afișare: „0,22” sub 1, „4,5” peste. */
export function formatDensity(d: number) {
  return d.toLocaleString("ro-RO", d < 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Eticheta stării: fundal colorat + iconiță + cuvânt (culoarea nu apare niciodată singură). */
export default function LevelPill({ level }: { level: Level }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold text-graphite ${TONE_BG[level.tone]}`}>
      <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
        <path d={TONE_ICON[level.tone]} />
      </svg>
      {level.label}
    </span>
  );
}

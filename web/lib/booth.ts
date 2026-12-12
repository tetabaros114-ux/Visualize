/* Calculele comune ale raportului de stand (pagina Standuri și raportul printabil /sponsor/raport):
   formatarea cifrelor, vârful de trafic și costul pe vizitator. Costul standului îl scrie omul în
   pagină (câmpul „Cât a costat standul?”) și stă doar în acest browser (localStorage); fără el,
   cifrele de cost nu apar. Restul vine doar din engine (modulul `booth`). */

import type { BoothBucket, BoothData } from "./engine";

/** Cheia din localStorage pentru costul standului (textul scris în câmp). */
export const BOOTH_COST_KEY = "vz-booth-cost";

export const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)}%`);
export const num = (n: number) => n.toLocaleString("ro-RO");
export const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

export function formatDwell(s: number | null): { value: string; unit: string } {
  if (s == null) return { value: "–", unit: "" };
  if (s < 60) return { value: String(Math.round(s)), unit: "s" };
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return { value: r ? `${m}:${String(r).padStart(2, "0")}` : String(m), unit: "min" };
}

/** Vârful de trafic: intervalul de 15 minute cu cei mai mulți trecători; cât timp nu există încă două
 *  intervale cu trecători, minutul cu cei mai mulți. */
export function peak(d: BoothData): { value: string; note: string } {
  const best = (bs: BoothBucket[]) => bs.reduce((a, b) => (b.passersby > a.passersby ? b : a));
  const h15 = (d.history ?? []).filter((b) => b.passersby > 0);
  if (h15.length >= 2) {
    const b = best(h15);
    return { value: `${hhmm(b.start)}–${hhmm(b.start + d.interval_s)}`, note: `${num(b.passersby)} trecători în 15 minute` };
  }
  const h1 = (d.history_1m ?? []).filter((b) => b.passersby > 0);
  if (h1.length) {
    const b = best(h1);
    return { value: hhmm(b.start), note: `minutul cu cei mai mulți trecători (${num(b.passersby)})` };
  }
  return { value: "–", note: "încă nu avem destule date" };
}

/** Suma în euro scrisă de om: „2500”, „2 500”, „2.500”, „2500,50” sau „2500.50”. Null dacă e gol sau nu e o sumă. */
export function parseEuro(text: string): number | null {
  const t = text.replace(/[\s €]/g, "");
  if (!t) return null;
  let norm = t;
  if (t.includes(",")) norm = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) norm = t.replace(/\./g, "");
  if (!/^\d+(\.\d+)?$/.test(norm)) return null;
  const v = Number(norm);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Euro, ca în România: „0,31 €”, „2.500 €” (simbolul pus de mână: unele browsere scriu „EUR”). */
export function formatEuro(v: number, decimals = 2) {
  return `${v.toLocaleString("ro-RO", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} €`;
}

/** Costul pe vizitator oprit / intrat; null acolo unde nu e niciun vizitator (nu se împarte la 0). */
export function costPerVisitor(cost: number | null, d: Pick<BoothData, "stopped" | "entered">) {
  if (cost == null) return null;
  return { stopped: d.stopped > 0 ? cost / d.stopped : null, entered: d.entered > 0 ? cost / d.entered : null };
}

"use client";

import { ShieldCheck, Store, Timer, type Icon } from "@/components/icons";
import { useAlertStore, type Alert } from "@/lib/alerts";
import { eventsOf, type BoothData, type EngineEvent, type ToiletsData } from "@/lib/engine";
import { useHistory, type History } from "@/lib/history";
import { anim } from "@/lib/org";
import { BigNum, InfoButton, SEP } from "./bits";

/* „Impact azi” pe Acasă: ce a adus VISUALIZE azi, doar din datele engine-ului, fără nicio cifră
   pusă de mână:
   - alertele rezolvate și timpul mediu de reacție, din istoricul stărilor fiecărei alerte
     (de la „Nouă” până la primul pas al echipei: Văzut, Echipă trimisă, Rezolvat sau Alarmă falsă);
   - oamenii numărați la standurile sponsorilor (trecători, opriri, intrări: totalurile modulului `booth`);
   - timpul total de așteptare la cozi = suma, pe fiecare minut de azi, a oamenilor la coadă
     (oameni × minute, din /history; minutul curent cântărește cât a trecut din el).
   Ce nu are date nu apare; fără nicio cifră, nu apare nici cardul. */

const num = (n: number) => Math.round(n).toLocaleString("ro-RO");
const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });

/** O durată în cuvinte scurte: „45 s”, „1 min 54 s”, „1 h 5 min”. */
export function formatDuration(s: number) {
  const t = Math.max(0, Math.round(s));
  if (t < 60) return `${t} s`;
  if (t < 3600) {
    const m = Math.floor(t / 60);
    const r = t % 60;
    return r ? `${m} min ${r} s` : `${m} min`;
  }
  const h = Math.floor(t / 3600);
  const m = Math.round((t % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Alertele de azi: câte sunt rezolvate și cât a durat, în medie, până la primul pas al echipei. */
export function alertImpact(alerts: Alert[]) {
  let resolved = 0;
  let falseAlarms = 0;
  const reactions: number[] = [];
  for (const a of alerts) {
    if (a.status === "resolved") resolved++;
    if (a.status === "false_alarm") falseAlarms++;
    const start = a.history.find((h) => h.status === "new")?.ts ?? a.ts;
    const first = a.history.find((h) => h.status !== "new" && h.ts >= start);
    if (first) reactions.push(first.ts - start);
  }
  if (!resolved && !reactions.length) return null;
  const reactionS = reactions.length ? reactions.reduce((x, y) => x + y, 0) / reactions.length : null;
  return { resolved, total: alerts.length, falseAlarms, reactionS, reacted: reactions.length };
}

/** Totalurile standurilor (toate camerele cu modulul `booth`). */
export function boothImpact(latest: Record<string, EngineEvent>) {
  const booths = eventsOf<BoothData>(latest, "booth");
  if (!booths.length) return null;
  const sum = (k: "passersby" | "stopped" | "entered") => booths.reduce((x, b) => x + (b.data[k] ?? 0), 0);
  return { passersby: sum("passersby"), stopped: sum("stopped"), entered: sum("entered"), since: Math.min(...booths.map((b) => b.data.since)), stands: booths.length };
}

/** Oameni × minute la toate cozile, din istoricul pe minut. */
export function waitImpact(h: History | null) {
  if (!h) return null;
  let personMin = 0;
  let queues = 0;
  const minutes = new Set<number>();
  for (const zones of Object.values(h.cameras)) {
    for (const s of Object.values(zones)) {
      if (s.module !== "toilets") continue;
      let any = false;
      for (const p of s.points) {
        if (!p.n || p.people == null) continue;
        const w = p.t >= h.current ? Math.min(1, Math.max(0, (h.now - p.t) / 60)) : 1;
        personMin += p.people * w;
        minutes.add(p.t);
        any = true;
      }
      if (any) queues++;
    }
  }
  if (!queues) return null;
  return { personMin, queues, minutes: minutes.size };
}

/** Oameni × minute ca durată: minute sub 2 ore, apoi ore (cu o zecimală sub 10 ore). */
function waitValue(personMin: number): { value: string; unit: string } {
  if (personMin < 120) return { value: num(personMin), unit: "min" };
  const h = personMin / 60;
  return { value: h < 10 ? h.toLocaleString("ro-RO", { maximumFractionDigits: 1 }) : num(h), unit: "ore" };
}

type Item = { key: string; icon: Icon; label: string; info: string; value: string; unit?: string; ge?: boolean; foot: React.ReactNode };

export default function ImpactToday({ latest, i }: { latest: Record<string, EngineEvent>; i: number }) {
  const { alerts } = useAlertStore();
  const day = useHistory(true).data;

  const a = alertImpact(alerts);
  const b = boothImpact(latest);
  const w = waitImpact(day);
  const atLeast = eventsOf<ToiletsData>(latest, "toilets").some((e) => e.data.at_least);

  const items: Item[] = [];
  if (a)
    items.push({
      key: "alerts",
      icon: ShieldCheck,
      label: "Alerte rezolvate",
      info: "Alertele de azi marcate „Rezolvat”. Reacția = de la apariția alertei până la primul pas al echipei (Văzut, Echipă trimisă, Rezolvat sau Alarmă falsă), din istoricul fiecărei alerte.",
      value: num(a.resolved),
      unit: `din ${num(a.total)}`,
      foot: (
        <>
          {a.reactionS != null && <>reacție medie în {formatDuration(a.reactionS)}</>}
          {a.falseAlarms > 0 && (
            <>
              {a.reactionS != null && SEP}
              {a.falseAlarms === 1 ? "1 alarmă falsă" : `${num(a.falseAlarms)} alarme false`}
            </>
          )}
        </>
      ),
    });
  if (b)
    items.push({
      key: "booths",
      icon: Store,
      label: "Oameni la standuri",
      info: `Oamenii numărați de ${b.stands === 1 ? "camera standului" : `camerele celor ${b.stands} standuri`} de la ${hhmm(b.since)}: câți au trecut prin fața standului, câți s-au oprit cel puțin 4 secunde și câți au intrat. Anonim, fără imagini.`,
      value: num(b.passersby),
      unit: "trecători",
      foot: (
        <>
          {num(b.stopped)} s-au oprit{SEP}
          {num(b.entered)} au intrat
        </>
      ),
    });
  if (w && w.personMin > 0) {
    const v = waitValue(w.personMin);
    items.push({
      key: "wait",
      icon: Timer,
      label: "Timp total la cozi",
      info: `Suma, pe fiecare minut de azi, a oamenilor care stăteau la coadă (oameni × minute), la ${w.queues === 1 ? "o coadă" : `${w.queues} cozi`}, din ${formatDuration(w.minutes * 60)} cu date.${atLeast ? " La food court camera nu-i vede pe toți, deci totalul e un minim (≥)." : ""}`,
      value: v.value,
      unit: v.unit,
      ge: atLeast,
      foot: (
        <>
          {num(w.personMin)} oameni × minute{SEP}
          {w.queues === 1 ? "o coadă" : `${w.queues} cozi`}
        </>
      ),
    });
  }
  if (!items.length) return null;

  return (
    <section className="card imp" aria-labelledby="impact" {...anim(i)}>
      <h2 id="impact" className="imp-t">
        Impact azi
      </h2>
      <div className="imp-g">
        {items.map(({ key, icon: I, label, info, value, unit, ge, foot }, k) => (
          <div key={key} className="imp-i">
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
            <div className="kpi-v">
              <BigNum value={value} ge={ge} unit={unit} delay={(i + k) * 55 + 250} />
            </div>
            <p className="imp-f">{foot}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

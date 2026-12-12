"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Ban, Footprints, Users, Utensils, type Icon } from "@/components/icons";
import { CROWD_LEVELS, formatDensity, NO_DATA, type Tone } from "@/components/LevelPill";
import { AnimatedNumber, LivePill, Skeleton, TONE_DOT } from "@/components/ui";
import { ARROW, CARD_L } from "@/components/styles";
import { eventsOf, isFresh, useCameras, useEngine, useNow, type BoothData, type CrowdData, type ToiletsData } from "@/lib/engine";
import { manualRate, withEstimates } from "@/lib/estimate";

/* Pagina de start, partea vie: LIVE (în ecranul platformei) și cele 4 funcționalități, fiecare cu
   cifra ei de acum, din engine: cât de aglomerat e (și ce prag înseamnă risc), cât se așteaptă la food
   court (estimativ), standul și zona interzisă. În stilul cardurilor lui Flo: antet de 32 px, cifra mare
   la 16 px, subsolul gri la 8 px; sub o linie, pe scurt, ce înseamnă. */

type SafetyData = { people: number; entries_total: number; restricted_seconds: number };

const num = (n: number) => n.toLocaleString("ro-RO");

/** LIVE: dacă primim date de la sistem (pus în bara ecranului cu platforma). */
export function EngineLive() {
  const { connected } = useEngine();
  return <LivePill live={connected} label={connected ? "LIVE" : "Se conectează"} />;
}

function useFeatures() {
  const { latest: raw } = useEngine();
  const latest = withEstimates(raw);
  const cameras = useCameras(10000);
  const now = useNow(1000);
  const [t0, setT0] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setT0(Date.now()), 0);
    return () => clearTimeout(id);
  }, []);
  const fresh = (ts: number) => isFresh(ts, now);
  const crowd = eventsOf<CrowdData>(latest, "crowd").find((e) => fresh(e.ts));
  const food = eventsOf<ToiletsData>(latest, "toilets").find((e) => fresh(e.ts) && manualRate(e.camera_id));
  const booth = eventsOf<BoothData>(latest, "booth").find((e) => fresh(e.ts));
  const safety = eventsOf<SafetyData>(latest, "safety").find((e) => fresh(e.ts));
  const nameOf = (id?: string) => cameras.find((c) => c.id === id)?.public_name?.split(",")[0] ?? null;
  // până vin datele: schelet, nu liniuță (2,5 s), ca să nu clipească „fără date”
  const waiting = !t0 || now - t0 < 2500;
  return { crowd, food, booth, safety, nameOf, waiting };
}

const Circle = ({ Icon: I }: { Icon: Icon }) => (
  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border border-o-line bg-polar text-graphite">
    <I size={16} strokeWidth={1.75} />
  </span>
);

const Dot = ({ tone }: { tone: Tone }) => <i aria-hidden className={`sq sm ${TONE_DOT[tone]}`} />;

/** Cifra mare: „≥” gri în față dacă e „cel puțin”, unitatea la 8 px. */
function Big({ value, decimals = 0, unit, ge = false, text }: { value?: number; decimals?: number; unit: string; ge?: boolean; text?: string }) {
  return (
    <p className="flex items-baseline gap-2">
      {ge && <span className="text-32 font-medium text-o-text-3">≥</span>}
      {text != null ? (
        <span className="text-48 font-semibold tracking-[-0.02em]">{text}</span>
      ) : (
        <AnimatedNumber value={value ?? 0} decimals={decimals} className="text-48 font-semibold tracking-[-0.02em]" />
      )}
      <span className="text-14 text-o-text-2">{unit}</span>
    </p>
  );
}

function Feature({
  href,
  Icon: I,
  label,
  big,
  foot,
  loading,
  children,
}: {
  href: string;
  Icon: Icon;
  label: string;
  big: React.ReactNode;
  foot: React.ReactNode;
  loading: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex">
      <Link
        href={href}
        className={`group ${CARD_L} flex w-full flex-col p-6 transition-[border-color,box-shadow,transform] duration-300 ease-out hover:-translate-y-1 hover:border-o-line-2 hover:shadow-[0_24px_48px_-24px_rgba(29,29,31,0.25)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-electric`}
      >
        <div className="flex h-8 items-center gap-2">
          <Circle Icon={I} />
          <h3 className="truncate text-14 font-semibold">{label}</h3>
        </div>
        <div className="mt-4 min-h-[52px]">{loading ? <Skeleton className="h-[52px] w-40" /> : big}</div>
        <div className="mt-2 flex min-h-5 flex-wrap items-center gap-x-2 text-[12.5px] text-o-text-2">{loading ? <Skeleton className="h-4 w-48" /> : foot}</div>
        <div className="mt-6 flex flex-1 flex-col gap-4 border-t border-o-line pt-6 text-[13px] text-o-text-2">{children}</div>
        <span className="mt-6 inline-flex items-center gap-2 text-[13px] font-semibold text-electric">
          Vezi în platformă <ArrowRight size={16} className={ARROW} />
        </span>
      </Link>
    </li>
  );
}

const SEP = <span className="text-o-text-3">·</span>;

/** Pragurile de densitate (aceleași ca în engine: density_yellow 4, density_red 6 oameni/m²). */
function Thresholds({ yellow, red }: { yellow: number; red: number }) {
  const rows: [Tone, string, string][] = [
    ["good", "Liber", `sub ${yellow} oameni/m²`],
    ["warning", "Prea aglomerat", `${yellow}–${red} oameni/m²`],
    ["critical", "Risc", `peste ${red} oameni/m²`],
  ];
  return (
    <ul className="flex flex-col gap-2">
      {rows.map(([tone, word, range]) => (
        <li key={word} className="flex items-center gap-2">
          <Dot tone={tone} />
          <b className="font-semibold text-graphite">{word}</b>
          {SEP}
          <span>{range}</span>
        </li>
      ))}
    </ul>
  );
}

export function Features() {
  const { crowd, food, booth, safety, nameOf, waiting } = useFeatures();
  const c = crowd?.data;
  const level = c?.level ? CROWD_LEVELS[c.level] : NO_DATA;
  const q = food?.data;
  const rate = food ? manualRate(food.camera_id) : null;
  const b = booth?.data;
  const s = safety?.data;
  const dash = <Big text="–" unit="" />;

  return (
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <Feature
        href="/ops/multime"
        Icon={Users}
        label={`Aglomerație · ${nameOf(crowd?.camera_id) ?? "Scena mare"}`}
        loading={!c && waiting}
        big={c?.density != null ? <Big value={c.density} decimals={c.density < 1 ? 2 : 1} unit="oameni/m²" ge={c.at_least !== false} /> : dash}
        foot={
          <>
            <span className="inline-flex items-center gap-2 font-semibold text-graphite">
              <Dot tone={level.tone} />
              {level.label}
            </span>
            {c && (
              <>
                {SEP}
                <span>{num(Math.round(c.people))} oameni văzuți</span>
              </>
            )}
          </>
        }
      >
        <p>Câți oameni stau pe fiecare metru pătrat, din camera de deasupra scenei:</p>
        <Thresholds yellow={c?.density_yellow ?? 4} red={c?.density_red ?? 6} />
      </Feature>

      <Feature
        href="/ops"
        Icon={Utensils}
        label="Coada la food court"
        loading={!q && waiting}
        big={q?.est_wait_min != null ? <Big value={Math.max(1, Math.round(q.est_wait_min))} unit="min" ge={q.at_least} /> : dash}
        foot={
          q ? (
            <span>
              <b className="font-semibold text-graphite">estimativ</b> <span className="text-o-text-3">·</span> {q.at_least ? "cel puțin " : ""}
              {q.people} {q.people === 1 ? "om" : "oameni"} la coadă
            </span>
          ) : (
            <span>Coada nu trimite date acum</span>
          )
        }
      >
        <p>
          Cât aștepți la ridicarea comenzii: oamenii de la coadă împărțiți la {rate ? formatDensity(rate) : "1,8"} comenzi pe minut, ritmul
          numărat de mână la acest local.
        </p>
        <p>Plecările nu se pot număra sigur din cameră, așa că timpul e estimativ, nu măsurat.</p>
      </Feature>

      <Feature
        href="/sponsor"
        Icon={Footprints}
        label={`Trafic · ${nameOf(booth?.camera_id) ?? "Standul partenerului"}`}
        loading={!b && waiting}
        big={b ? <Big value={b.passersby} unit={b.passersby === 1 ? "trecător" : "trecători"} /> : dash}
        foot={
          b ? (
            <>
              <span>{num(b.stopped)} s-au oprit</span>
              {SEP}
              <span>{num(b.entered)} au intrat</span>
            </>
          ) : (
            <span>Standul nu trimite date acum</span>
          )
        }
      >
        <p>Pâlnia standului pentru sponsor: trecător → s-a oprit (cel puțin 4 s în fața standului) → a intrat, plus cât a stat.</p>
      </Feature>

      <Feature
        href="/ops/alerte"
        Icon={Ban}
        label={`Zona interzisă · ${nameOf(safety?.camera_id) ?? "Backstage"}`}
        loading={!s && waiting}
        big={<Big value={s?.restricted_seconds ?? 1} unit="s până la alertă" />}
        foot={
          s ? (
            <span>
              Acum: {s.people} {s.people === 1 ? "om" : "oameni"} în zonă
            </span>
          ) : (
            <span>Zona nu trimite date acum</span>
          )
        }
      >
        <p>Cine stă în zonă mai mult de o secundă declanșează o alertă cu cadrul de la intrare, pe ecranul echipei.</p>
        <p>La test: 4 intrări prinse din 4, nicio alarmă falsă.</p>
      </Feature>
    </ul>
  );
}

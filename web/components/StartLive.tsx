"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "@/components/icons";
import { CROWD_LEVELS, NO_DATA } from "@/components/LevelPill";
import { AnimatedNumber, ConnectionError, LiveBadge, Skeleton, StatusPill, type Tone } from "@/components/ui";
import { ARROW, CARD_D, LABEL } from "@/components/styles";
import { eventsOf, isFresh, useCameras, useEngine, useNow, type BoothData, type CrowdData, type ToiletsData } from "@/lib/engine";

/* Pagina de start, partea vie: banda cu 3 cifre din engine și cele 3 experiențe, cu miniaturi care
   folosesc aceleași date. Pe graphite. */

type Phase = "loading" | "error" | "live";

const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
const num = (n: number) => n.toLocaleString("ro-RO");

function useSummary() {
  const { connected, latest } = useEngine();
  const cameras = useCameras(10000);
  const now = useNow(1000);
  const [t0, setT0] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setT0(Date.now()), 0);
    return () => clearTimeout(id);
  }, []);

  const fresh = (ts: number) => isFresh(ts, now);
  const queues = eventsOf<ToiletsData>(latest, "toilets").filter((q) => fresh(q.ts));
  const booth = eventsOf<BoothData>(latest, "booth").find((b) => fresh(b.ts));
  const crowd = eventsOf<CrowdData>(latest, "crowd").find((c) => fresh(c.ts));
  const nameOf = (id?: string) => cameras.find((c) => c.id === id)?.public_name ?? null;

  const timed = queues.filter((q) => q.data.est_wait_min != null).sort((a, b) => a.data.est_wait_min! - b.data.est_wait_min!);
  const hasData = queues.length + (booth ? 1 : 0) + (crowd ? 1 : 0) > 0;
  const phase: Phase = hasData ? "live" : !connected && t0 && now - t0 > 4000 ? "error" : "loading";

  return {
    phase,
    queueCount: queues.length,
    queuePeople: queues.reduce((a, q) => a + q.data.people, 0),
    queueAtLeast: queues.some((q) => q.data.at_least),
    fastest: timed[0] ? { name: (nameOf(timed[0].camera_id) ?? "Toalete").split(",")[0], min: Math.max(1, Math.round(timed[0].data.est_wait_min!)) } : null,
    booth: booth?.data ?? null,
    crowd: crowd?.data ?? null,
    crowdName: nameOf(crowd?.camera_id) ?? "Scena mare",
  };
}

type Summary = ReturnType<typeof useSummary>;

const crowdLevel = (c: CrowdData | null) => (c?.level ? CROWD_LEVELS[c.level] : NO_DATA);

/* ---------------- banda „Acum, din camere” ---------------- */

function Stat({ label, children, caption, loading }: { label: string; children: React.ReactNode; caption?: React.ReactNode; loading: boolean }) {
  return (
    <div className="p-6 md:p-8">
      <p className={`${LABEL} text-fg-2`}>{label}</p>
      <div className="mt-4 min-h-16">{loading ? <Skeleton dark className="h-14 w-36" /> : children}</div>
      <div className="mt-2 min-h-7 text-14 text-fg-2">{loading ? <Skeleton dark className="mt-1 h-4 w-48" /> : caption}</div>
    </div>
  );
}

function Big({ value, decimals = 0, unit }: { value: number; decimals?: number; unit?: string }) {
  return (
    <p className="flex items-baseline gap-2">
      <AnimatedNumber value={value} decimals={decimals} className="text-56 font-semibold tracking-[-0.02em] md:text-64" />
      {unit && <span className="text-20 text-fg-2">{unit}</span>}
    </p>
  );
}

export function LiveBand() {
  const s = useSummary();
  const loading = s.phase === "loading";
  const level = crowdLevel(s.crowd);
  return (
    <section aria-labelledby="acum" className={`${CARD_D} overflow-hidden`}>
      <div className="flex items-center justify-between gap-4 border-b border-hair-d px-6 py-4 md:px-8">
        <h2 id="acum" className={`${LABEL} text-fg-2`}>
          Acum, din camere
        </h2>
        <LiveBadge dark live={s.phase === "live"} label={s.phase === "live" ? "Live" : s.phase === "loading" ? "Se conectează" : "Fără conexiune"} />
      </div>
      {s.phase === "error" ? (
        <div className="p-6 md:p-8">
          <ConnectionError dark />
        </div>
      ) : (
        <div className="grid divide-y divide-hair-d md:grid-cols-3 md:divide-x md:divide-y-0">
          <Stat
            label="Oameni la coadă"
            loading={loading}
            caption={s.queueCount ? `${s.queueAtLeast ? "Cel puțin, " : ""}la ${s.queueCount} ${s.queueCount === 1 ? "coadă" : "cozi"}: toalete și mâncare` : "Nicio coadă urmărită acum"}
          >
            <Big value={s.queuePeople} unit={s.queuePeople === 1 ? "om" : "oameni"} />
          </Stat>
          <Stat
            label="Trecători pe la stand"
            loading={loading}
            caption={s.booth ? `${num(s.booth.stopped)} s-au oprit · de la ${hhmm(s.booth.since)}` : "Standul nu trimite date"}
          >
            {s.booth ? <Big value={s.booth.passersby} /> : <p className="text-56 font-semibold text-fg-3 md:text-64">–</p>}
          </Stat>
          <Stat
            label={`Aglomerație · ${s.crowdName}`}
            loading={loading}
            caption={
              <span className="flex flex-wrap items-center gap-2">
                <StatusPill tone={level.tone as Tone} label={level.label} size="sm" />
                {s.crowd && <span>{s.crowd.at_least ? "cel puțin · " : ""}{num(Math.round(s.crowd.people))} oameni văzuți</span>}
              </span>
            }
          >
            {s.crowd?.density != null ? <Big value={s.crowd.density} decimals={2} unit="oameni/m²" /> : <p className="text-56 font-semibold text-fg-3 md:text-64">–</p>}
          </Stat>
        </div>
      )}
    </section>
  );
}

/* ---------------- miniaturile ecranelor ---------------- */

function FanThumb({ s }: { s: Summary }) {
  const level = crowdLevel(s.crowd);
  return (
    <div aria-hidden className="absolute left-1/2 top-6 h-[260px] w-[232px] -translate-x-1/2 rounded-t-[36px] border border-b-0 border-white/[0.14] bg-surface p-2">
      <div className="h-full rounded-t-[28px] bg-graphite px-3 pt-8">
        <div className="absolute left-1/2 top-4 h-4 w-16 -translate-x-1/2 rounded-full bg-black" />
        <div className="rounded-2xl border border-hair-d bg-surface p-3">
          <div className="flex items-center justify-between">
            <span className={`${LABEL} text-fg-2`}>Acum la festival</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/icon-color.svg" alt="" className="h-3 w-auto" />
          </div>
          <p className="mt-3 text-12 text-fg-2">{s.fastest ? s.fastest.name : "Cea mai rapidă coadă"}</p>
          <div className="mt-1 flex items-end justify-between">
            <p className="text-24 font-semibold tabular-nums text-polar">
              {s.fastest ? s.fastest.min : "–"} <span className="text-14 font-normal text-fg-2">min</span>
            </p>
            <StatusPill tone="good" label="Rapid" size="sm" />
          </div>
          <div className="my-3 h-px bg-white/[0.08]" />
          <div className="flex items-center justify-between">
            <span className="text-12 text-polar">{s.crowdName}</span>
            <StatusPill tone={level.tone as Tone} label={level.label} size="sm" />
          </div>
        </div>
      </div>
    </div>
  );
}

function FestivalThumb({ s }: { s: Summary }) {
  const level = crowdLevel(s.crowd);
  const idx = s.crowd?.level === "red" ? 2 : s.crowd?.level === "yellow" ? 1 : 0;
  const seg = ["bg-good", "bg-warning", "bg-critical"];
  return (
    <div aria-hidden className="absolute inset-x-6 top-6 grid grid-cols-[1.3fr_1fr] gap-2">
      <div className="rounded-xl border border-hair-d bg-graphite p-3">
        <div className="flex items-center justify-between gap-2">
          <span className={`${LABEL} truncate text-fg-2`}>{s.crowdName}</span>
          <StatusPill tone={level.tone as Tone} label={level.label} size="sm" />
        </div>
        <p className="mt-4 text-24 font-semibold tabular-nums text-polar">
          {s.crowd?.density != null ? s.crowd.density.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "–"}
          <span className="ml-1 text-14 font-normal text-fg-2">/m²</span>
        </p>
        <div className="mt-3 grid grid-cols-3 gap-1">
          {seg.map((c, i) => (
            <span key={c} className={`h-1.5 rounded-full ${i === idx && s.crowd ? c : "bg-white/[0.08]"}`} />
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-hair-d bg-graphite p-3">
        <span className={`${LABEL} text-fg-2`}>Alerte</span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/face-color.svg" alt="" className="mt-4 h-auto w-8" />
        <p className="mt-2 text-12 text-polar">Totul e liniștit</p>
      </div>
      <div className="col-span-2 flex items-center justify-between gap-3 rounded-xl border border-hair-d bg-graphite p-3">
        <span className={`${LABEL} text-fg-2`}>În zonă</span>
        <span className="text-12 text-polar">
          <b className="font-semibold tabular-nums">{s.crowd ? num(Math.round(s.crowd.people)) : "–"}</b> oameni văzuți ·{" "}
          <b className="font-semibold tabular-nums">{s.crowd?.area_m2 != null ? s.crowd.area_m2.toLocaleString("ro-RO") : "–"}</b> m²
        </span>
      </div>
    </div>
  );
}

function SponsorThumb({ s }: { s: Summary }) {
  const b = s.booth;
  const rows = [
    ["Trecători", b?.passersby ?? 0],
    ["S-au oprit", b?.stopped ?? 0],
    ["Au intrat", b?.entered ?? 0],
  ] as const;
  const max = Math.max(1, b?.passersby ?? 1);
  const bars = (b?.history_1m ?? []).slice(-14).map((x) => x.stopped);
  const bmax = Math.max(1, ...bars);
  return (
    <div aria-hidden className="absolute inset-x-6 bottom-0 top-6 rounded-t-xl bg-polar p-4 text-graphite">
      <span className={`${LABEL} text-muted`}>Pâlnia standului</span>
      <div className="mt-3 flex flex-col gap-2">
        {rows.map(([l, v]) => (
          <div key={l} className="grid grid-cols-[64px_1fr_48px] items-center gap-2 text-12">
            <span className="text-muted">{l}</span>
            <span className="h-2 rounded-full bg-black/[0.06]">
              <span className="block h-full rounded-full bg-graphite" style={{ width: `${b ? Math.max(4, (v / max) * 100) : 0}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums">{b ? num(v) : "–"}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex h-14 items-end gap-1">
        {(bars.length ? bars : Array.from({ length: 14 }, () => 0)).map((v, i, a) => (
          <span key={i} className={`flex-1 rounded-t-[3px] ${i === a.length - 1 ? "bg-graphite" : "bg-graphite/25"}`} style={{ height: `${Math.max(6, (v / bmax) * 100)}%` }} />
        ))}
      </div>
    </div>
  );
}

const EXPERIENCES = [
  {
    href: "/fan",
    n: "01",
    who: "Fan",
    title: "Experiența fanului",
    text: "Cât aștepți la cozi și cât de aglomerat e la scenă, direct în aplicația festivalului.",
    Thumb: FanThumb,
  },
  {
    href: "/ops",
    n: "02",
    who: "Festival",
    title: "Experiența festivalului",
    text: "Densitatea mulțimii pe fiecare zonă și alertele de siguranță, pentru echipa de pe teren.",
    Thumb: FestivalThumb,
  },
  {
    href: "/sponsor",
    n: "03",
    who: "Sponsor",
    title: "Experiența sponsorului",
    text: "Câți au trecut pe lângă stand, câți s-au oprit, câți au intrat și cât au stat.",
    Thumb: SponsorThumb,
  },
];

export function ExperienceCards() {
  const s = useSummary();
  return (
    <ul className="grid gap-6 lg:grid-cols-3">
      {EXPERIENCES.map(({ href, n, who, title, text, Thumb }) => (
        <li key={href} className="flex">
          <Link
            href={href}
            className={`group ${CARD_D} flex w-full flex-col p-2 transition-[border-color,transform] duration-200 ease-out hover:-translate-y-0.5 hover:border-white/[0.16] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-electric`}
          >
            <div className="relative h-60 overflow-hidden rounded-xl bg-surface-2">
              <Thumb s={s} />
            </div>
            <div className="flex flex-1 flex-col px-4 pb-4 pt-6 md:px-6 md:pb-6">
              <p className={`${LABEL} text-fg-2`}>
                {n} · {who}
              </p>
              <h3 className="mt-2 text-24 font-semibold text-polar">{title}</h3>
              <p className="mt-2 text-16 text-fg-2">{text}</p>
              <span className="mt-auto inline-flex items-center gap-2 pt-6 text-14 font-semibold text-polar">
                Deschide <ArrowRight size={16} className={ARROW} />
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

"use client";

import {
  eventsOf,
  isFresh,
  useCameras,
  useEngine,
  useNow,
  type CameraInfo,
  type CrowdData,
  type ToiletsData,
} from "@/lib/engine";

/* Pragurile de afișare pentru fan (minute de așteptare). */
const WAIT_OK_MIN = 5;
const WAIT_LONG_MIN = 10;

type Level = { label: string; tone: "good" | "warning" | "critical" };

function waitLevel(min: number | null): Level | null {
  if (min == null) return null;
  if (min <= WAIT_OK_MIN) return { label: "Rapid", tone: "good" };
  if (min <= WAIT_LONG_MIN) return { label: "Moderat", tone: "warning" };
  return { label: "Lung", tone: "critical" };
}

const CROWD: Record<CrowdData["level"], Level> = {
  green: { label: "Liber", tone: "good" },
  yellow: { label: "Aglomerat", tone: "warning" },
  red: { label: "Foarte aglomerat", tone: "critical" },
};

const TONE_BG = { good: "bg-good", warning: "bg-warning", critical: "bg-critical" };

function formatWait(min: number | null) {
  if (min == null) return "–";
  if (min < 1) return "sub 1 min";
  return `~${Math.round(min)} min`;
}

/** Iconul + eticheta stării (culoarea nu apare niciodată singură). */
function LevelPill({ level }: { level: Level }) {
  const icon = level.tone === "good" ? "M3 8.5l3 3 7-7" : level.tone === "warning" ? "M8 3v6M8 12.5v.5" : "M4 4l8 8M12 4l-8 8";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-polar px-2.5 py-1 text-sm font-medium text-graphite">
      <span className={`grid size-4 place-items-center rounded-full ${TONE_BG[level.tone]}`} aria-hidden>
        <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke={level.tone === "warning" ? "#1d1d1f" : "#fff"} strokeWidth="2.4" strokeLinecap="round">
          <path d={icon} />
        </svg>
      </span>
      {level.label}
    </span>
  );
}

function KindIcon({ kind }: { kind?: string | null }) {
  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-glacier text-sm font-semibold text-electric" aria-hidden>
      {kind === "food" ? (
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 11h16a8 8 0 0 1-16 0zM8 7c0-1.5 1-2 1-3.5M12 7c0-1.5 1-2 1-3.5M16 7c0-1.5 1-2 1-3.5" />
        </svg>
      ) : (
        "WC"
      )}
    </span>
  );
}

function nameOf(cams: CameraInfo[], id: string) {
  const c = cams.find((x) => x.id === id);
  return { name: c?.public_name || c?.name || id, kind: c?.public_kind };
}

export default function FanWidget({ compact = false }: { compact?: boolean }) {
  const { connected, latest } = useEngine();
  const cameras = useCameras(5000);
  const now = useNow(1000);

  const queues = eventsOf<ToiletsData>(latest, "toilets")
    .map((e) => ({ ...e, ...nameOf(cameras, e.camera_id), fresh: isFresh(e.ts, now) }))
    .sort((a, b) => Number(b.fresh) - Number(a.fresh) || (a.data.est_wait_min ?? 1e9) - (b.data.est_wait_min ?? 1e9));
  // „cea mai rapidă” doar între cozi de același fel (toalete cu toalete), dacă sunt cel puțin două
  const isFastest = (q: (typeof queues)[number]) => {
    const same = queues.filter((o) => o.kind === q.kind && o.fresh && o.data.est_wait_min != null);
    return same.length > 1 && same[0].camera_id === q.camera_id && same[0].zone_id === q.zone_id;
  };
  const crowds = eventsOf<CrowdData>(latest, "crowd").map((e) => ({ ...e, ...nameOf(cameras, e.camera_id), fresh: isFresh(e.ts, now) }));
  const lastTs = Math.max(0, ...queues.map((q) => q.ts), ...crowds.map((c) => c.ts));
  const ago = now && lastTs ? Math.max(0, Math.round(now / 1000 - lastTs)) : null;
  const loading = !connected && queues.length === 0 && crowds.length === 0;

  return (
    <div className={`flex w-full flex-col gap-5 text-graphite ${compact ? "p-4" : "p-5"}`}>
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/icon-color.svg" alt="" className="size-7" />
          <div>
            <h1 className="text-lg font-semibold leading-tight">Acum la festival</h1>
            <p className="text-xs text-muted" aria-live="polite">
              {ago == null ? "Se actualizează live" : ago <= 2 ? "Actualizat chiar acum" : `Actualizat acum ${ago} s`}
            </p>
          </div>
        </div>
      </header>

      {!connected && !loading && (
        <p role="status" className="rounded-2xl bg-warning/15 px-4 py-3 text-sm">
          Fără conexiune. Cifrele de mai jos pot fi vechi.
        </p>
      )}

      <section aria-labelledby="cozi" className="flex flex-col gap-3">
        <h2 id="cozi" className="text-sm font-semibold uppercase tracking-wide text-muted">
          Cât aștepți
        </h2>
        {loading ? (
          [0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-[20px] bg-white" />)
        ) : queues.length === 0 ? (
          <p className="rounded-[20px] bg-white px-5 py-6 text-center text-muted">Nimic de raportat acum.</p>
        ) : (
          queues.map((q) => {
            const lvl = waitLevel(q.data.est_wait_min);
            const best = isFastest(q);
            return (
              <article
                key={`${q.camera_id}|${q.zone_id}`}
                className={`rounded-[20px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-2 transition-opacity ${
                  best ? "ring-electric" : "ring-transparent"
                } ${q.fresh ? "" : "opacity-50"}`}
              >
                <div className="flex items-start gap-3">
                  <KindIcon kind={q.kind} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate font-medium">{q.name}</h3>
                      {best && (
                        <span className="rounded-full bg-electric px-2 py-0.5 text-xs font-semibold text-white">
                          Cea mai rapidă
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <div className="text-4xl font-semibold leading-none">{q.fresh ? formatWait(q.data.est_wait_min) : "–"}</div>
                        <div className="mt-1.5 text-sm text-muted">
                          {q.fresh
                            ? `${q.data.at_least ? "cel puțin " : ""}${q.data.people} ${q.data.people === 1 ? "om" : "oameni"} la coadă`
                            : "fără date recente"}
                        </div>
                      </div>
                      {q.fresh && lvl && <LevelPill level={lvl} />}
                    </div>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      <section aria-labelledby="aglomeratie" className="flex flex-col gap-3">
        <h2 id="aglomeratie" className="text-sm font-semibold uppercase tracking-wide text-muted">
          Cât de aglomerat e
        </h2>
        {crowds.length === 0 ? (
          <p className="rounded-[20px] bg-white px-5 py-4 text-sm text-muted">Încă nu avem date de aglomerație.</p>
        ) : (
          crowds.map((c) => (
            <article
              key={`${c.camera_id}|${c.zone_id}`}
              className={`flex items-center justify-between gap-3 rounded-[20px] bg-white p-4 ${c.fresh ? "" : "opacity-50"}`}
            >
              <h3 className="font-medium">{c.name}</h3>
              {c.fresh ? <LevelPill level={CROWD[c.data.level]} /> : <span className="text-sm text-muted">fără date recente</span>}
            </article>
          ))
        )}
      </section>

      <footer className="text-center text-xs text-muted">Date anonime: doar cifre, fără imagini · VISUALIZE</footer>
    </div>
  );
}

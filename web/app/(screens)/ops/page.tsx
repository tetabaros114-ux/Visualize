"use client";

import BlurToggle from "@/components/BlurToggle";
import LevelPill, { CROWD_LEVELS, NO_DATA, formatDensity } from "@/components/LevelPill";
import RoleBar from "@/components/RoleBar";
import { engineUrl, eventsOf, isFresh, useCameras, useEngine, useNow, type CrowdData } from "@/lib/engine";

/** Scala densității: trei benzi (liber / aglomerat / foarte aglomerat) cu pragurile scrise și un
 *  marcaj la valoarea de acum. Culorile de stare sunt doar fundalul benzilor; cifrele sunt text. */
function DensityMeter({ value, yellow, red }: { value: number; yellow: number; red: number }) {
  const max = Math.max(red * 1.35, value * 1.1);
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div
      role="img"
      aria-label={`Densitate ${formatDensity(value)} oameni pe metru pătrat. Galben de la ${yellow}, roșu de la ${red}.`}
      title={`${formatDensity(value)} oameni/m² · galben de la ${yellow}/m², roșu de la ${red}/m²`}
      className="pt-1"
    >
      <div className="relative h-3">
        <div className="absolute inset-0 flex gap-0.5 overflow-hidden rounded-full">
          <div className="bg-good/40" style={{ width: pct(yellow) }} />
          <div className="bg-warning/40" style={{ width: `calc(${pct(red)} - ${pct(yellow)})` }} />
          <div className="flex-1 bg-critical/40" />
        </div>
        <div
          className="absolute -top-1 h-5 w-1 -translate-x-1/2 rounded-full bg-white ring-2 ring-graphite transition-[left] duration-500"
          style={{ left: pct(value) }}
        />
      </div>
      <div className="relative mt-1.5 h-4 text-xs tabular-nums text-polar/60">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: pct(yellow) }}>{yellow}</span>
        <span className="absolute -translate-x-1/2" style={{ left: pct(red) }}>{red}</span>
        <span className="absolute right-0">oameni/m²</span>
      </div>
    </div>
  );
}

export default function OpsPage() {
  const { connected, latest } = useEngine();
  const cameras = useCameras(5000);
  const now = useNow(1000);
  const crowds = eventsOf<CrowdData>(latest, "crowd").map((e) => {
    const cam = cameras.find((c) => c.id === e.camera_id);
    return { ...e, cam, name: cam?.public_name || cam?.name || e.camera_id, fresh: isFresh(e.ts, now) };
  });

  return (
    <>
      <RoleBar
        current="festival"
        dark
        whatYouSee="Ecranul organizatorului și al echipei de siguranță: cât de deasă e mulțimea în fiecare zonă, cozile și alertele de cădere și de zonă interzisă. Cifra din mulțime e un minim: camera nu-i vede pe toți."
      />
      <main className="flex-1 bg-graphite text-polar">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-6">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-arctic">Siguranță</p>
              <h1 className="mt-1 text-3xl font-semibold">Mulțime și alerte</h1>
              <p className="text-sm text-polar/70">Pentru organizator și echipa de siguranță · densitatea pe zone, în timp real</p>
            </div>
            <BlurToggle dark />
          </header>

          <section aria-labelledby="densitate" className="flex flex-col gap-4">
            <h2 id="densitate" className="text-sm font-semibold uppercase tracking-wide text-polar/60">
              Densitatea mulțimii
            </h2>
            {crowds.length === 0 ? (
              <p className="rounded-[20px] bg-white/5 px-5 py-6 text-polar/70 ring-1 ring-white/10">
                {connected
                  ? "Nicio cameră de mulțime nu trimite date acum."
                  : "Fără conexiune cu engine-ul. Reîncercăm."}
              </p>
            ) : (
              crowds.map((c) => {
                const d = c.data;
                const level = c.fresh && d.level ? CROWD_LEVELS[d.level] : NO_DATA;
                return (
                  <article
                    key={`${c.camera_id}|${c.zone_id}`}
                    className="grid gap-5 rounded-[24px] bg-white/5 p-4 ring-1 ring-white/10 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
                  >
                    <figure className="flex flex-col gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`${engineUrl()}/video/${c.camera_id}`}
                        alt={`Fluxul camerei ${c.name}, cu zona de mulțime desenată`}
                        className="block h-auto w-full rounded-2xl bg-black"
                      />
                      {c.cam?.credit && <figcaption className="text-xs text-polar/50">{c.cam.credit}</figcaption>}
                    </figure>

                    <div className="flex flex-col gap-5 p-1">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-lg font-semibold leading-tight">{c.name}</h3>
                          <p className="text-sm text-polar/60">Zona {c.zone_id}</p>
                        </div>
                        <LevelPill level={level} />
                      </div>

                      {d.density == null ? (
                        <p className="text-polar/70">Zona nu are suprafață (area_m2): densitatea nu se poate calcula.</p>
                      ) : (
                        <>
                          <div className={c.fresh ? "" : "opacity-50"}>
                            <p className="text-sm text-polar/70">{d.at_least === false ? "Densitate" : "Densitate, cel puțin"}</p>
                            <p className="flex items-baseline gap-2">
                              <span className="text-6xl font-semibold leading-none tabular-nums">{formatDensity(d.density)}</span>
                              <span className="text-polar/70">oameni/m²</span>
                            </p>
                          </div>
                          <DensityMeter value={d.density} yellow={d.density_yellow ?? 4} red={d.density_red ?? 6} />
                        </>
                      )}

                      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
                        <dt className="text-polar/60">Oameni văzuți în zonă</dt>
                        <dd className="text-right font-medium tabular-nums">{c.fresh ? d.people : "–"}</dd>
                        <dt className="text-polar/60">Suprafața zonei</dt>
                        <dd className="text-right font-medium tabular-nums">
                          {d.area_m2 ? `${Math.round(d.area_m2)} m²` : "–"}
                        </dd>
                        {d.agitation != null && (
                          <>
                            <dt className="text-polar/60">Agitație</dt>
                            <dd className="text-right font-medium">{d.agitated ? "Da, verificați camera" : "Nu"}</dd>
                          </>
                        )}
                      </dl>

                      <p className="text-xs leading-relaxed text-polar/50">
                        În mulțimea deasă camera nu îi vede pe toți (oamenii se acoperă unii pe alții), deci cifra e un minim.
                      </p>
                    </div>
                  </article>
                );
              })
            )}
          </section>

          <section aria-labelledby="alerte" className="flex flex-col gap-4">
            <h2 id="alerte" className="text-sm font-semibold uppercase tracking-wide text-polar/60">
              Alerte
            </h2>
            <p className="rounded-[20px] bg-white/5 px-5 py-6 text-polar/70 ring-1 ring-white/10">
              Alertele de cădere, de zonă interzisă și de agitație apar aici după ce pornim modulul de siguranță.
            </p>
          </section>
        </div>
      </main>
    </>
  );
}

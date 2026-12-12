"use client";

import { Bell, Toilet, Users } from "@/components/icons";
import { AlertBanner } from "@/components/org/AlertsPanel";
import { LevelText, SEP } from "@/components/org/bits";
import { ConnNote, DeltaPill, DensityChartCard, Kpi, ZoneCard } from "@/components/org/cards";
import ImpactToday from "@/components/org/Impact";
import { isActive, useAlertStore } from "@/lib/alerts";
import { useHistoryEst as useHistory } from "@/lib/estimate";
import { deltaAgo, seriesOf } from "@/lib/history";
import { formatDensity, useOrg } from "@/lib/org";

/* Acasă (platforma organizatorului, design v3 al lui Flo): alerta cea mai importantă, trei cifre
   (alerte active, cea mai aglomerată zonă, coada cea mai lungă), „Impact azi” (components/org/Impact.tsx:
   alerte rezolvate, oameni la standuri, timpul total la cozi), densitatea pe intervale și zonele
   urmărite. Toate cifrele sunt live, din engine; variațiile și graficul apar când engine-ul are
   istoricul pe minut (/history). */

export default function HomePage() {
  const { zones, latest } = useOrg(1000);
  const { alerts } = useAlertStore();
  const h = useHistory().data;

  const active = alerts.filter(isActive);
  const crit = active.filter((a) => a.severity === "critical").length;
  const closed = alerts.length - active.length;

  const crowd = zones.filter((z) => z.type === "crowd").sort((a, b) => b.num - a.num)[0];
  const queues = zones.filter((z) => z.type === "queue");
  const longest = [...queues].sort((a, b) => b.num - a.num || (b.queue?.people ?? 0) - (a.queue?.people ?? 0))[0];

  const crowdDelta = crowd ? deltaAgo(seriesOf(h, crowd.camera_id, crowd.zone_id), "density", 10) : null;
  const queueDelta = longest && longest.unit === "min" ? deltaAgo(seriesOf(h, longest.camera_id, longest.zone_id), "est_wait_min", 15) : null;

  const tracked = [...zones].sort((a, b) => Number(b.type === "crowd") - Number(a.type === "crowd") || b.num - a.num);

  return (
    <>
      <ConnNote />
      <AlertBanner />
      <div className="kpis">
        <Kpi
          i={1}
          icon={Bell}
          label="Alerte active"
          info="Alertele deschise acum: noi, văzute sau cu echipa trimisă. Cele rezolvate sau marcate „alarmă falsă” se închid."
          value={String(active.length)}
          pill={crit > 0 ? <span className="pill np">{crit === 1 ? "1 critică" : `${crit} critice`}</span> : undefined}
          foot={
            <>
              {alerts.length} azi{SEP}
              {closed} {closed === 1 ? "închisă" : "închise"}
            </>
          }
        />
        <Kpi
          i={2}
          icon={Users}
          label="Cea mai aglomerată zonă"
          info="Zona de mulțime cu cea mai mare densitate acum: oamenii văzuți de cameră pe metru pătrat. Camera nu-i vede pe toți, deci cifra e un minim (≥)."
          value={crowd?.value ?? null}
          ge={crowd?.ge}
          unit="oameni/m²"
          pill={<DeltaPill d={crowdDelta} fmt={formatDensity} />}
          foot={
            crowd ? (
              <>
                {crowd.level && (
                  <>
                    <LevelText level={crowd.level} />
                    {SEP}
                  </>
                )}
                <span className="tx">{crowd.short}</span>
              </>
            ) : (
              <span className="tx">Nicio zonă de mulțime nu trimite date.</span>
            )
          }
        />
        <Kpi
          i={3}
          icon={Toilet}
          label="Coada cea mai lungă"
          info="Coada cu cel mai mare timp de așteptare estimat: oamenii la coadă împărțiți la ritmul în care pleacă. La food court camera nu poate număra plecările: acolo timpul e estimativ, din ritmul numărat de mână (1,8 comenzi pe minut)."
          value={longest?.value ?? null}
          ge={longest?.ge}
          unit={longest?.unit}
          pill={<DeltaPill d={queueDelta} fmt={(v) => `${Math.round(v)} min`} />}
          foot={
            longest ? (
              <>
                <span className="tx">{longest.short}</span>
                {longest.unit === "min" && (
                  <>
                    {SEP}
                    {longest.queue!.people} oameni la coadă
                  </>
                )}
              </>
            ) : (
              <span className="tx">Nicio coadă nu trimite date.</span>
            )
          }
        />
      </div>
      <ImpactToday latest={latest} i={4} />
      <DensityChartCard zones={zones} i={5} />
      {tracked.length > 0 && (
        <div className="zones3">
          {tracked.map((z, k) => (
            <ZoneCard key={z.key} z={z} i={6 + k} />
          ))}
        </div>
      )}
    </>
  );
}

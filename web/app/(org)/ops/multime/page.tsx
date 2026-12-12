"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ArrowDown, ArrowUp, Maximize2 } from "@/components/icons";
import BarChart from "@/components/org/BarChart";
import CamVideo from "@/components/org/CamVideo";
import { BigNum, LevelText, SEP, Seg } from "@/components/org/bits";
import { ConnNote, RANGES, densityScale, useBars, type Range } from "@/components/org/cards";
import { STATUS_WORD, kindWord, useAlerts } from "@/lib/alerts";
import { deltaAgo, seriesOf, useHistory } from "@/lib/history";
import { anim, fmt1, formatDensity, useOrg, type Level, type Zone } from "@/lib/org";

/* Mulțime (platforma organizatorului, design v3 al lui Flo): pentru fiecare zonă de mulțime,
   densitatea de acum (cel puțin X oameni/m²), nivelul, evoluția pe intervale și imaginea camerei.
   Graficul și variația apar când engine-ul are istoricul pe minut (/history); până atunci, la mijloc
   stă scala cu pragurile și densitatea de acum. */

const RANGES3 = RANGES.filter((r) => r.id !== "day");

/** Scala nivelurilor, fără istoric: pragurile și unde e densitatea acum (o linie, un punct). */
function Scale({ z }: { z: Zone }) {
  const d = z.crowd!;
  const yellow = d.density_yellow ?? 4;
  const red = d.density_red ?? 6;
  const top = Math.max(red + 2, Math.ceil(z.num * 1.2));
  const pct = (v: number) => `${Math.min(100, (v / top) * 100)}%`;
  return (
    <div className="mz-scale">
      <div className="sc-track" aria-hidden>
        <span className="sc-th" style={{ left: pct(yellow) }}>
          <i className="sq sm yellow" />
          {yellow}
        </span>
        <span className="sc-th" style={{ left: pct(red) }}>
          <i className="sq sm red" />
          {red}
        </span>
        <span className="sc-now" style={{ left: pct(z.num) }} />
      </div>
      <div className="sc-x" aria-hidden>
        <span>0</span>
        <span>{top} oameni/m²</span>
      </div>
      <dl className="mz-facts">
        {d.area_m2 != null && (
          <div>
            <dt>Suprafața zonei</dt>
            <dd>{fmt1(d.area_m2)} m²</dd>
          </div>
        )}
        <div>
          <dt>Praguri</dt>
          <dd>
            {yellow} și {red} oameni/m²
          </dd>
        </div>
      </dl>
    </div>
  );
}

function ZoneRow({ z, i, range, now }: { z: Zone; i: number; range: Range; now: number }) {
  const h = useHistory().data;
  const bars = useBars(z, "density", range);
  const alerts = useAlerts();
  const d = z.crowd!;
  const yellow = d.density_yellow ?? 4;
  const red = d.density_red ?? 6;
  const delta = deltaAgo(seriesOf(h, z.camera_id, z.zone_id), "density", 10);
  const since = Math.max(0, Math.round(now / 1000 - z.ts));
  const sc = bars ? densityScale(Math.max(...bars.vals.map((v) => v ?? 0), z.num), yellow) : null;
  // o alertă de mulțime din intervalul graficului, ca etichetă peste grafic
  const flag = bars && alerts.find((a) => a.camera_id === z.camera_id && (a.kind === "agitation" || a.kind === "crowd") && a.ts >= bars.starts[0]);
  const motion = d.agitation == null ? null : d.agitated ? "Mișcare agitată" : "Mișcare calmă";
  return (
    <div className="card mz" {...anim(1 + i)}>
      <div className="mz-l">
        <div className="hd">
          <span className="hd-t b mz-n" title={z.name}>
            {z.short}
          </span>
        </div>
        <div className="t3 s12">
          {z.cam}
          {SEP}
          {z.fresh ? `actualizat acum ${since} s` : "fără date noi"}
        </div>
        <div className="kpi-b" style={{ marginTop: 24 }}>
          <div className="kpi-v">
            <BigNum value={z.value} ge={z.ge} unit="oameni/m²" delay={i * 55 + 250} />
          </div>
          {delta != null && (
            <div className="kpi-f mz-d">
              {delta >= 0 ? <ArrowUp size={12} strokeWidth={2.2} /> : <ArrowDown size={12} strokeWidth={2.2} />}
              {formatDensity(Math.abs(delta))} în 10 min
            </div>
          )}
        </div>
        <span className="sp" />
        <div className="kpi-f">
          {z.level && <LevelText level={z.level as Level} />}
          {motion ? (
            <>
              {SEP}
              {motion}
            </>
          ) : (
            <>
              {SEP}
              <span className="tx">{Math.round(d.people)} oameni văzuți</span>
            </>
          )}
        </div>
      </div>
      <div className="mz-c">
        {bars && sc ? (
          <>
            {flag && (
              <span className="mz-flag">
                <Activity size={12} strokeWidth={2} />
                {kindWord(flag)} · {STATUS_WORD[flag.status].toLowerCase()}
              </span>
            )}
            <BarChart
              vals={bars.vals}
              labels={bars.labels}
              yMax={sc.top}
              yTicks={sc.near ? [0, yellow, red, sc.top] : sc.ticks}
              ths={sc.near ? [[yellow, "y"], [red, "r"]] : []}
              every={3}
              gap={8}
              fmt={formatDensity}
              unit="oameni/m²"
              ge={z.ge}
              tipTitle={(k) => bars.titles[k]}
              minHeight={140}
            />
          </>
        ) : (
          <Scale z={z} />
        )}
      </div>
      <div className="cam-img mz-v">
        <CamVideo id={z.camera_id} alt={`${z.cam}, ${z.name}: imaginea camerei, cu zona desenată`} />
        <span className="ov" style={{ left: 8, top: 8 }}>
          <span className="ldot" />
          LIVE
        </span>
        <Link className="ov" style={{ right: 8, bottom: 8 }} href={`/ops/camere?cam=${encodeURIComponent(z.camera_id)}`}>
          <Maximize2 size={12} strokeWidth={2.2} />
          Mărește
        </Link>
      </div>
    </div>
  );
}

export default function CrowdPage() {
  const { zones, now } = useOrg(1000);
  const { available } = useHistory();
  const [range, setRange] = useState<Range>("30");
  const crowd = zones.filter((z) => z.type === "crowd").sort((a, b) => b.num - a.num);
  const yellow = crowd[0]?.crowd?.density_yellow ?? 4;
  const red = crowd[0]?.crowd?.density_red ?? 6;
  return (
    <>
      <ConnNote />
      <div className="row mz-top" {...anim(0)}>
        <span className="kpi-f mz-leg">
          <LevelText level="green" />
          <span className="t3">sub {yellow}</span>
          <LevelText level="yellow" />
          <span className="t3">
            {yellow}–{red}
          </span>
          <LevelText level="red" />
          <span className="t3">peste {red} oameni/m²</span>
        </span>
        <span className="sp" />
        <span className="t3 s12">≥ = cel puțin</span>
        {available && <Seg label="Intervalul" value={range} onChange={setRange} items={RANGES3} />}
      </div>
      {crowd.map((z, i) => (
        <ZoneRow key={z.key} z={z} i={i} range={range} now={now} />
      ))}
      {crowd.length === 0 && (
        <div className="card al-empty" {...anim(1)}>
          <b>Nicio zonă de mulțime nu trimite date acum.</b>
          <span className="t2 s13">Camera de deasupra scenei pornește din engine; cifrele apar aici imediat.</span>
        </div>
      )}
    </>
  );
}

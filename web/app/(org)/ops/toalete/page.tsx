"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowDownUp, ChevronsUpDown, Clock, Timer, Users, Video, Zap } from "@/components/icons";
import BarChart from "@/components/org/BarChart";
import { BigNum, SEP, Seg } from "@/components/org/bits";
import { ConnNote, DeltaPill, Kpi, RANGES, useBars, type Range } from "@/components/org/cards";
import { useHistoryEst as useHistory } from "@/lib/estimate";
import { deltaAgo, seriesOf } from "@/lib/history";
import { anim, fmt1, useOrg, type Zone } from "@/lib/org";

/* Toalete (platforma organizatorului, design v3 al lui Flo): blocurile de toalete, cu oamenii la
   coadă, timpul estimat și ritmul de servire, toate din engine (modulul `toilets`). Variațiile,
   tendința și graficul apar când engine-ul are istoricul pe minut (/history). */

const RANGES_T = RANGES.filter((r) => r.id !== "15");
const RATE_NOTE: Record<string, string> = { default: "estimat", blend: "estimat", measured: "", off: "" };
const minFmt = (v: number) => `${Math.round(v)} min`;

function niceTop(max: number) {
  const step = max <= 6 ? 2 : max <= 12 ? 4 : max <= 30 ? 10 : 20;
  const top = Math.max(step * 2, Math.ceil((max * 1.15) / step) * step);
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  return { top, ticks };
}

function WaitChart({ blocks, i }: { blocks: Zone[]; i: number }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [range, setRange] = useState<Range>("60");
  const [open, setOpen] = useState(false);
  const z = blocks.find((b) => b.key === picked) ?? blocks[0];
  const bars = useBars(z, "est_wait_min", range, 12);
  const h = useHistory().data;
  if (!z || !bars) return null;
  const d = deltaAgo(seriesOf(h, z.camera_id, z.zone_id), "est_wait_min", 15);
  const sc = niceTop(Math.max(...bars.vals.map((v) => v ?? 0), z.queue?.est_wait_min ?? 0, 1));
  return (
    <div className="card cc" {...anim(i)} style={{ flex: "1 1 0", minHeight: 300 }}>
      <div className="cc-h">
        <div className="hd">
          <span className="cc-l" style={{ position: "relative" }}>
            Timp estimat
            {blocks.length > 1 && (
              <button type="button" className="info-b" aria-label="Alege blocul" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                <ChevronsUpDown size={14} strokeWidth={1.75} />
              </button>
            )}
            {open && (
              <span className="pop dd">
                {blocks.map((b) => (
                  <button key={b.key} type="button" className="dd-o" onClick={() => (setPicked(b.key), setOpen(false))}>
                    {b.short}
                  </button>
                ))}
              </span>
            )}
          </span>
          <span className="t3 fw5 s13 cc-z">{z.short}</span>
          <span className="sp" />
          <Seg label="Intervalul" value={range} onChange={setRange} items={RANGES_T} />
        </div>
        <div className="cc-v">
          <BigNum value={z.value} unit="min" cls="v" />
          <DeltaPill d={d} fmt={minFmt} />
          {d != null && <span className="t3 s12">față de acum 15 min</span>}
        </div>
      </div>
      <BarChart
        vals={bars.vals}
        labels={bars.labels}
        yMax={sc.top}
        yTicks={sc.ticks}
        every={1}
        gap={16}
        fmt={(v) => String(Math.round(v))}
        unit="min"
        tipTitle={(k) => `${bars.titles[k]} · ${z.short}`}
      />
    </div>
  );
}

export default function ToiletsPage() {
  const { zones, shownCams, camLabel } = useOrg(1000);
  const h = useHistory().data;
  const [byWait, setByWait] = useState(true);

  const blocks = zones.filter((z) => z.type === "queue" && z.kind === "toilets");
  const timed = blocks.filter((z) => z.queue?.est_wait_min != null);
  const sorted = [...blocks].sort((a, b) => (byWait ? b.num - a.num : a.short.localeCompare(b.short, "ro")));
  const longest = [...timed].sort((a, b) => b.num - a.num)[0];
  const fastest = timed.length > 1 ? [...timed].sort((a, b) => a.num - b.num)[0] : undefined;
  const off = shownCams.filter((c) => !c.running && c.public_kind === "toilets");
  const maxWait = Math.max(10, ...timed.map((z) => z.num));

  const people = blocks.reduce((s, z) => s + (z.queue?.people ?? 0), 0);
  const rate = timed.reduce((s, z) => s + (z.queue?.served_per_min ?? 0), 0);
  const ge = blocks.some((z) => z.queue?.at_least);
  const trend = (z: Zone, field: "est_wait_min" | "people", min = 10) => deltaAgo(seriesOf(h, z.camera_id, z.zone_id), field, min);
  const pDeltas = blocks.map((z) => trend(z, "people"));
  const pDelta = h && pDeltas.every((d) => d != null) ? pDeltas.reduce((s, d) => s + (d ?? 0), 0) : null;
  const pPct = pDelta != null && people - pDelta > 0 ? (pDelta / (people - pDelta)) * 100 : null;

  return (
    <>
      <ConnNote />
      <div className="kpis">
        <Kpi
          i={1}
          icon={Clock}
          label="Coada cea mai lungă"
          info="Blocul cu cel mai mare timp de așteptare estimat: oamenii la coadă împărțiți la ritmul în care pleacă."
          value={longest?.value ?? null}
          unit="min"
          pill={longest && <DeltaPill d={trend(longest, "est_wait_min", 15)} fmt={minFmt} />}
          foot={
            longest ? (
              <>
                <span className="tx">{longest.short}</span>
                {SEP}
                {longest.queue!.people} oameni
              </>
            ) : (
              <span className="tx">Niciun bloc nu trimite date.</span>
            )
          }
        />
        {fastest ? (
          <Kpi
            i={2}
            icon={Zap}
            label="Cea mai rapidă"
            info="Blocul cu cel mai mic timp de așteptare estimat acum."
            value={fastest.value}
            unit="min"
            pill={<DeltaPill d={trend(fastest, "est_wait_min", 15)} fmt={minFmt} />}
            foot={
              <>
                <span className="tx">{fastest.short}</span>
                {SEP}
                {fastest.queue!.people} oameni
              </>
            }
          />
        ) : (
          <Kpi
            i={2}
            icon={Timer}
            label="Ritm de servire"
            info="Câți oameni pleacă pe minut din coadă (netezit). La pornire, engine-ul pleacă de la o valoare implicită și trece treptat la ce măsoară."
            value={longest?.queue?.served_per_min != null ? fmt1(longest.queue.served_per_min) : null}
            unit="oameni/min"
            foot={
              longest ? (
                <>
                  <span className="tx">{longest.short}</span>
                  {RATE_NOTE[longest.queue!.rate_source] && (
                    <>
                      {SEP}
                      {RATE_NOTE[longest.queue!.rate_source]}
                    </>
                  )}
                </>
              ) : (
                <span className="tx">–</span>
              )
            }
          />
        )}
        <Kpi
          i={3}
          icon={Users}
          label="Oameni la coadă acum"
          info="Toți oamenii la coadă la toalete, adunați pe blocuri."
          value={blocks.length ? String(people) : null}
          ge={ge}
          pill={pPct != null && Math.abs(pPct) >= 1 ? <DeltaPill d={pPct} fmt={(v) => `${Math.round(v)}%`} /> : undefined}
          foot={
            <>
              {blocks.length === 1 ? "1 bloc" : `${blocks.length} blocuri`}
              {rate > 0 && (
                <>
                  {SEP}
                  {fmt1(rate)} oameni/min
                </>
              )}
            </>
          }
        />
      </div>

      <div className="card toil-card" {...anim(4)}>
        <div className="hd" style={{ marginBottom: 8 }}>
          <span className="hd-t b">Blocuri de toalete</span>
          <span className="t3 s13 toil-sub">{byWait ? "sortate după timpul de așteptare" : "sortate după nume"}</span>
          <span className="sp" />
          <button type="button" className="btn" onClick={() => setByWait((v) => !v)}>
            <ArrowDownUp size={14} strokeWidth={1.75} />
            Sortează
          </button>
        </div>
        <div className="tbl-w">
          <table className="tbl">
            <colgroup>
              <col style={{ width: 168 }} />
              <col style={{ width: 80 }} />
              <col style={{ width: 168 }} />
              <col style={{ width: 192 }} />
              <col style={{ width: 96 }} />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th>Bloc</th>
                <th>La coadă</th>
                <th className={byWait ? "on" : ""}>
                  Timp estimat
                  {byWait && <ArrowDown size={12} strokeWidth={2.2} />}
                </th>
                <th>Ritm de servire</th>
                <th>Tendință</th>
                <th>Camera</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((z, k) => {
                const q = z.queue!;
                const est = q.est_wait_min;
                const t = trend(z, est != null ? "est_wait_min" : "people");
                return (
                  <tr key={z.key}>
                    <td>
                      <div className="tcell">
                        <b className="fw6" title={z.name} style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                          {z.short}
                        </b>
                        {byWait && k === 0 && timed.length > 1 && z === longest && <span className="tag">Cea mai lungă</span>}
                      </div>
                    </td>
                    <td>
                      {q.at_least ? "≥ " : ""}
                      {q.people}
                    </td>
                    <td>
                      {est != null ? (
                        <div className="tcell">
                          <div className="track">
                            <div className="hatch grow" style={{ width: `${Math.min(100, (est / maxWait) * 100)}%`, "--dl": `${200 + k * 40}ms` } as React.CSSProperties} />
                          </div>
                          <b className="fw6">{Math.round(est)} min</b>
                        </div>
                      ) : (
                        <span className="t3">fără estimare</span>
                      )}
                    </td>
                    <td className="t2">
                      {q.served_per_min != null ? (
                        <>
                          {fmt1(q.served_per_min)} oameni/min
                          {RATE_NOTE[q.rate_source] && <span className="t3"> · {RATE_NOTE[q.rate_source]}</span>}
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                    <td>{t != null ? <DeltaPill d={t} fmt={est != null ? minFmt : (v) => String(Math.round(v))} /> : <span className="t3">–</span>}</td>
                    <td>
                      <Link className="tcell t2" href={`/ops/camere?cam=${encodeURIComponent(z.camera_id)}`}>
                        <Video size={14} strokeWidth={1.75} />
                        {z.cam}
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {off.map((c) => (
                <tr key={c.id} className="t3">
                  <td>
                    <b className="fw6" title={c.public_name || c.name}>
                      {(c.public_name || c.name).split(",")[0]}
                    </b>
                  </td>
                  <td>–</td>
                  <td colSpan={3}>Camera nu rulează acum.</td>
                  <td>
                    <span className="tcell">
                      <Video size={14} strokeWidth={1.75} />
                      {camLabel(c.id)}
                    </span>
                  </td>
                </tr>
              ))}
              {sorted.length === 0 && off.length === 0 && (
                <tr>
                  <td colSpan={6} className="t3">
                    Nicio cameră de toalete nu trimite date acum.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {timed.length > 0 && <WaitChart blocks={[...timed].sort((a, b) => b.num - a.num)} i={5} />}
    </>
  );
}

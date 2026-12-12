"use client";

import { useCallback, useState } from "react";
import { ArrowDown, ArrowUp, Calendar, ListFilter } from "@/components/icons";
import AlertDrawer from "@/components/org/AlertDrawer";
import { useWhere } from "@/components/org/AlertsPanel";
import Dropdown from "@/components/org/Dropdown";
import { Dot, Seg, SevText, StatusChip } from "@/components/org/bits";
import { ConnNote } from "@/components/org/cards";
import { STATUS_WORD, durationNow, formatDuration, hhmm, kindWord, useAlertStore, type AlertStatus, type Severity } from "@/lib/alerts";
import { anim, useOrg } from "@/lib/org";
import { setQuery, useQuery } from "@/lib/prefs";

/* Alerte (platforma organizatorului, design v3 al lui Flo): toate alertele de azi, cu filtre după
   gravitate, tip, stare, zonă și interval; un click pe rând deschide detaliul (?id=<id>), cu
   butoanele care schimbă starea alertei în engine. */

type SevF = "all" | Severity;
type When = "today" | "hour";

export default function AlertsPage() {
  const { alerts, available, loaded } = useAlertStore();
  const { now, shownCams } = useOrg(1000);
  const where = useWhere();
  const id = useQuery("id");
  const [sev, setSev] = useState<SevF>("all");
  const [kind, setKind] = useState<string | null>(null);
  const [status, setStatus] = useState<AlertStatus | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  const [when, setWhen] = useState<When>("today");
  const [asc, setAsc] = useState(false);
  const close = useCallback(() => setQuery("id", null), []);

  const inWhen = alerts.filter((a) => when === "today" || a.ts * 1000 > now - 3600_000);
  const count = (s: Severity) => inWhen.filter((a) => a.severity === s).length;
  const rows = inWhen
    .filter((a) => (sev === "all" || a.severity === sev) && (!kind || a.kind === kind) && (!status || a.status === status) && (!zone || a.camera_id === zone))
    .sort((a, b) => (asc ? a.ts - b.ts : b.ts - a.ts));
  const open = id ? alerts.find((a) => a.id === id) : undefined;
  const filtered = sev !== "all" || kind || status || zone;

  const uniq = <T,>(xs: T[]) => [...new Set(xs)];
  const kinds = uniq(alerts.map((a) => a.kind)).map((k) => ({ id: k, label: kindWord(alerts.find((a) => a.kind === k)!), count: inWhen.filter((a) => a.kind === k).length }));
  const zones = uniq(alerts.map((a) => a.camera_id)).map((c) => ({ id: c, label: where(alerts.find((a) => a.camera_id === c)!).zone }));
  const statuses = (Object.keys(STATUS_WORD) as AlertStatus[]).map((s) => ({ id: s, label: STATUS_WORD[s], count: inWhen.filter((a) => a.status === s).length }));
  const safetyOn = shownCams.some((c) => c.running && c.modules?.includes("safety"));

  return (
    <>
      <ConnNote />
      <div className="row al-tools" {...anim(0)}>
        <Seg
          label="Gravitatea"
          value={sev}
          onChange={setSev}
          items={[
            { id: "all", label: <>Toate <span className="c">{inWhen.length}</span></> },
            { id: "critical", label: <><Dot tone="red" />Critic <span className="c">{count("critical")}</span></> },
            { id: "warning", label: <><Dot tone="yellow" />Atenție <span className="c">{count("warning")}</span></> },
            { id: "info", label: <><Dot tone="grey" />Info <span className="c">{count("info")}</span></> },
          ]}
        />
        <Dropdown label="Tip" icon={<ListFilter size={14} strokeWidth={1.75} />} value={kind} options={kinds} onChange={setKind} />
        <Dropdown label="Stare" value={status} options={statuses} onChange={setStatus} />
        <Dropdown label="Zonă" value={zone} options={zones} onChange={setZone} />
        <Dropdown<When>
          label="Interval"
          icon={<Calendar size={14} strokeWidth={1.75} />}
          value={when}
          options={[
            { id: "today", label: "Azi" },
            { id: "hour", label: "Ultima oră" },
          ]}
          onChange={(v) => setWhen(v ?? "today")}
          allLabel={null}
        />
      </div>

      <div className="card al-card" {...anim(1)}>
        {rows.length > 0 ? (
          <div className="tbl-w">
            <table className="tbl">
              <colgroup>
                <col style={{ width: 120 }} />
                <col style={{ width: 232 }} />
                <col style={{ width: 240 }} />
                <col style={{ width: 88 }} />
                <col style={{ width: 200 }} />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th>Gravitate</th>
                  <th>Tip</th>
                  <th>Zona · camera</th>
                  <th aria-sort={asc ? "ascending" : "descending"}>
                    <button type="button" className="th-b" onClick={() => setAsc((v) => !v)} aria-label={asc ? "Ora: cele mai vechi primele" : "Ora: cele mai noi primele"}>
                      Ora
                      {asc ? <ArrowUp size={12} strokeWidth={2.2} /> : <ArrowDown size={12} strokeWidth={2.2} />}
                    </button>
                  </th>
                  <th>Durata</th>
                  <th>Stare</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const w = where(a);
                  const d = durationNow(a, now);
                  return (
                    <tr
                      key={a.id}
                      className={`click ${a.id === id ? "sel" : ""}`}
                      tabIndex={0}
                      aria-label={`${kindWord(a)}, ${w.zone}, ${hhmm(a.ts)}: deschide detaliul`}
                      onClick={() => setQuery("id", a.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setQuery("id", a.id))}
                    >
                      <td>
                        <SevText sev={a.severity} />
                      </td>
                      <td className="fw6">{kindWord(a)}</td>
                      <td className="t2">
                        {w.zone} · {w.cam}
                      </td>
                      <td>{hhmm(a.ts)}</td>
                      <td className="t2">
                        {formatDuration(d)}
                        {a.ongoing && " · în desfășurare"}
                      </td>
                      <td>
                        <StatusChip status={a.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="al-empty">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/face-color.svg" alt="" width={40} height={40} />
            {filtered ? (
              <>
                <b>Nicio alertă pentru filtrele alese.</b>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setSev("all");
                    setKind(null);
                    setStatus(null);
                    setZone(null);
                  }}
                >
                  Șterge filtrele
                </button>
              </>
            ) : (
              <>
                <b>{when === "hour" ? "Nicio alertă în ultima oră." : "Nicio alertă azi."}</b>
                <span className="t2 s13">
                  {!loaded
                    ? "Se încarcă…"
                    : !available
                      ? "Alertele apar aici imediat ce sistemul le trimite."
                      : safetyOn
                        ? "Totul e liniștit."
                        : "Camerele pentru cădere și zona interzisă nu sunt pornite acum."}
                </span>
              </>
            )}
          </div>
        )}
      </div>
      {open && <AlertDrawer key={open.id} a={open} onClose={close} />}
    </>
  );
}

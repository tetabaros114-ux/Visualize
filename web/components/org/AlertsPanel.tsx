"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "@/components/icons";
import { NEXT, SEV_DOT, SEV_WORD, STATUS_WORD, ago, alertText, closedAt, hhmm, isActive, kindWord, setAlertStatus, useAlertStore, type Alert } from "@/lib/alerts";
import { anim, useOrg } from "@/lib/org";
import { Dot, Seg, SevTile, StatusChip } from "./bits";
import Odo from "./Odo";

/* Alertele: coloana „Alerte active” din dreapta, cardul unei alerte și bannerul de pe Acasă
   (construite ca o notificare Apple: albe, singurul accent e cercul de stare). Datele și starea
   vin din engine (lib/alerts.ts). */

const ORDER = { critical: 0, warning: 1, info: 2 } as const;
export const byImportance = (a: Alert, b: Alert) =>
  Number(b.status === "new") - Number(a.status === "new") || ORDER[a.severity] - ORDER[b.severity] || b.ts - a.ts;

/** Unde s-a întâmplat: numele zonei (cameras.json) și „Cam N”. */
export function useWhere() {
  const { nameOf, camLabel } = useOrg(60_000);
  return (a: Alert) => ({ zone: a.camera_name || nameOf(a.camera_id), cam: camLabel(a.camera_id) });
}

export const alertHref = (a: Alert) => `/ops/alerte?id=${encodeURIComponent(a.id)}`;

export function AlertCard({ a, now, i }: { a: Alert; now: number; i: number }) {
  const where = useWhere()(a);
  const next = NEXT[a.status];
  return (
    <div className="card al" {...anim(i)}>
      <div className="al-top">
        <SevTile sev={a.severity} done={a.status === "resolved"} ping={a.status === "new" && a.severity === "critical"} />
        <Link href={alertHref(a)} className="sp" style={{ minWidth: 0 }}>
          <div className="nt-h">
            {SEV_WORD[a.severity]} · {ago(a.ts, now)}
          </div>
          <div className="al-ti">{kindWord(a)}</div>
          <div className="al-m">
            {where.zone} · {where.cam}
          </div>
        </Link>
      </div>
      <div className="row">
        <StatusChip status={a.status} />
        <span className="sp" />
        {next && (
          <button type="button" className="btn btn-sm" onClick={() => setAlertStatus(a.id, next)}>
            {STATUS_WORD[next]}
          </button>
        )}
      </div>
    </div>
  );
}

/** Coloana din dreapta: alertele deschise, apoi cele închise azi. */
export function AlertsColumn() {
  const { alerts: all, available } = useAlertStore();
  const { now, shownCams } = useOrg(1000);
  const [view, setView] = useState<"active" | "today">("active");
  const active = all.filter(isActive).sort(byImportance);
  const closed = all.filter((a) => !isActive(a)).sort((a, b) => (closedAt(b) ?? b.ts) - (closedAt(a) ?? a.ts));
  const cards = view === "active" ? active : [...active, ...closed];
  const safety = shownCams.filter((c) => c.modules?.includes("safety"));
  const safetyOn = safety.filter((c) => c.running).length;
  const where = useWhere();

  return (
    <aside className="acol" aria-label="Alerte active">
      <div className="ac-h" {...anim(0)}>
        <span className="ac-t">Alerte active</span>
        <span className="count" aria-label={`${active.length} alerte active`}>
          {active.length}
        </span>
        <span className="sp" />
        <Seg
          label="Ce alerte arăt"
          value={view}
          onChange={setView}
          items={[
            { id: "active", label: "Active" },
            { id: "today", label: "Azi" },
          ]}
        />
      </div>

      {cards.map((a, i) => (
        <AlertCard key={a.id} a={a} now={now} i={i + 1} />
      ))}

      {cards.length === 0 && (
        <div className="ac-empty" {...anim(1)}>
          {/* iconița-față a lui Flo: doar pentru stările liniștite */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/face-color.svg" alt="" />
          <b>{view === "active" ? "Nicio alertă activă." : "Nicio alertă azi."}</b>
          <p>Totul e liniștit.</p>
          {safety.length > 0 && safetyOn < safety.length && (
            <p className="t3 s12">
              {safetyOn === 0
                ? "Camerele pentru cădere și zona interzisă nu sunt pornite acum."
                : `Căderea și zona interzisă: ${safetyOn} din ${safety.length} camere pornite.`}
            </p>
          )}
          {!available && <p className="t3 s12">Alertele apar aici imediat ce sistemul le trimite.</p>}
        </div>
      )}

      {view === "active" && closed.length > 0 && (
        <>
          <div className="ac-sub" {...anim(cards.length + 1)}>
            Închise azi · {closed.length}
          </div>
          <div {...anim(cards.length + 2)}>
            {closed.slice(0, 5).map((a) => {
              const w = where(a);
              return (
                <Link key={a.id} className="ac-r" href={alertHref(a)}>
                  <Dot tone={SEV_DOT[a.severity]} />
                  <div className="sp" style={{ minWidth: 0 }}>
                    <b>
                      {kindWord(a)} · {w.zone}
                    </b>
                    <span className="m">
                      {hhmm(a.ts)} · {STATUS_WORD[a.status]}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}

      <Link className="lnk" href="/ops/alerte" {...anim(cards.length + 3)}>
        Vezi toate alertele
        <ArrowRight size={14} strokeWidth={2} />
      </Link>
    </aside>
  );
}

/** Bannerul de pe Acasă: cea mai importantă alertă deschisă, cu „Văzut” și „Vezi alerta”. */
export function AlertBanner() {
  const all = useAlertStore().alerts;
  const { now } = useOrg(1000);
  const where = useWhere();
  const a = all.filter(isActive).sort(byImportance)[0];
  if (!a) return null;
  const w = where(a);
  const text = alertText(a, now);
  const dur = text.match(/^(.*?)(\d+)( s\.)$/);
  return (
    <div className="banner anim" role="alert" key={a.id}>
      <SevTile sev={a.severity} lg ping={a.status === "new"} />
      <div className="sp" style={{ minWidth: 0 }}>
        <div className="nt-h">
          {SEV_WORD[a.severity]} · {ago(a.ts, now)} · {w.cam}
        </div>
        <div className="nt-t">
          {kindWord(a)} la {w.zone}
        </div>
        {text && (
          <div className="nt-b">
            {dur ? (
              <>
                {dur[1]}
                <Odo value={dur[2]} delay={0} />
                {dur[3]}
              </>
            ) : (
              text
            )}
          </div>
        )}
      </div>
      <div className="row acts" style={{ gap: 16 }}>
        {a.status === "new" && (
          <button type="button" className="btn btn-lg" onClick={() => setAlertStatus(a.id, "seen")}>
            Văzut
          </button>
        )}
        <Link className="btn btn-p btn-lg" href={alertHref(a)}>
          Vezi alerta
        </Link>
      </div>
    </div>
  );
}

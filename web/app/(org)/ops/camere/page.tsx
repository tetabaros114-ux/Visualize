"use client";

import { useEffect, useRef, useState } from "react";
import { LayoutGrid, Maximize2, Minimize2, RotateCcw, Square } from "@/components/icons";
import { byImportance } from "@/components/org/AlertsPanel";
import CamVideo from "@/components/org/CamVideo";
import { BlurSwitch } from "@/components/org/Shell";
import { Dot, SEP, Seg } from "@/components/org/bits";
import { ConnNote } from "@/components/org/cards";
import { SEV_DOT, SEV_WORD, isActive, kindWord, useAlerts, type Alert } from "@/lib/alerts";
import { restartCamera, type BoothData, type CrowdData, type EngineEvent, type ToiletsData } from "@/lib/engine";
import { anim, camStatus, formatDensity, useOrg } from "@/lib/org";
import { setQuery, useQuery } from "@/lib/prefs";

/* Camere (platforma organizatorului, design v3 al lui Flo): imaginea reală a fiecărei camere, cu
   chenarele și zonele desenate de engine; sub ea, ce măsoară camera acum. „Mărește” = o singură
   cameră, mare (?cam=<id>). Comutatorul Blur e cel comun tuturor ecranelor (implicit oprit). */

type Cam = ReturnType<typeof useOrg>["shownCams"][number];

/** Ce măsoară camera acum, într-un rând (din evenimentele engine-ului). */
function summary(c: Cam, latest: Record<string, EngineEvent>): string {
  if (!c.running) return "Cameră oprită";
  const ev = Object.values(latest).filter((e) => e.camera_id === c.id && e.type === "metric");
  const crowd = ev.find((e) => e.module === "crowd")?.data as CrowdData | undefined;
  if (crowd?.density != null) return `${crowd.at_least !== false ? "cel puțin " : ""}${formatDensity(crowd.density)} oameni/m²`;
  const q = ev.find((e) => e.module === "toilets")?.data as ToiletsData | undefined;
  if (q)
    return q.est_wait_min != null
      ? `${q.people} la coadă · ${Math.round(q.est_wait_min)} min`
      : `${q.at_least ? "cel puțin " : ""}${q.people} la coadă`;
  const b = ev.find((e) => e.module === "booth")?.data as BoothData | undefined;
  if (b) return `${b.passersby} trecători · ${b.stopped} opriri`;
  const st = camStatus(latest, c.id);
  return st ? `${st.people} oameni în cadru` : "Se pornește…";
}

/** Creditul clipului, doar pentru cele care nu sunt ale echipei (licența cere atribuirea). */
const thirdParty = (c: Cam) => (c.credit && /CC|©|Wikimedia|Pexels|CAVIAR/i.test(c.credit) ? c.credit : null);

function CamHead({ c, label, alert }: { c: Cam; label: string; alert?: Alert }) {
  return (
    <div className="cam-h">
      {alert && <Dot tone={SEV_DOT[alert.severity]} />}
      <b>{label}</b>
      <span className="t3 s12 z" title={c.public_name || c.name}>
        {c.public_name || c.name}
      </span>
      <span className="sp" />
      {c.running ? (
        <span className="live sm">
          <span className="ldot" />
          LIVE
        </span>
      ) : (
        <span className="live sm off">
          <span className="ldot" />
          Oprită
        </span>
      )}
    </div>
  );
}

/** Textul din subsolul cardului: alerta deschisă a camerei sau ce măsoară acum. */
const footText = (alert: Alert | undefined, text: string) => (alert ? `${SEV_WORD[alert.severity]} · ${kindWord(alert)}` : text);

function CamFoot({ alert, text, children }: { alert?: Alert; text: string; children: React.ReactNode }) {
  return (
    <div className="cam-f">
      {alert ? (
        <span className="tx fw6" style={{ color: "var(--graphite)" }} title={footText(alert, text)}>
          {SEV_WORD[alert.severity]}
          {SEP}
          {kindWord(alert)}
        </span>
      ) : (
        <span className="tx" title={text}>
          {text}
        </span>
      )}
      <span className="sp" />
      {children}
    </div>
  );
}

/** „Repornește clipul” (vederea unei camere): clipul o ia de la început, iar totalurile camerei
 *  (plecări, pâlnia standului, media densității) pornesc de la zero. Pentru prezentare: pornești clipul
 *  exact când vorbești despre el. */
function RestartClip({ id }: { id: string }) {
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const run = () => {
    setMsg("Repornesc…");
    restartCamera(id)
      .then((r) => setMsg(r.ok ? "Clipul a pornit de la început" : "Nu a mers. Încearcă din nou."))
      .catch(() => setMsg("Sistemul nu răspunde."))
      .finally(() => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setMsg(""), 5000);
      });
  };
  return (
    <>
      <span className="t3 s12" role="status" aria-live="polite">
        {msg}
      </span>
      <button type="button" className="btn btn-sm" onClick={run} disabled={msg === "Repornesc…"} title="Clipul o ia de la început; totalurile camerei pornesc de la zero">
        <RotateCcw size={12} strokeWidth={2} />
        Repornește clipul
      </button>
    </>
  );
}

export default function CamerePage() {
  const { shownCams, latest, camLabel } = useOrg(1000);
  const alerts = useAlerts().filter(isActive).sort(byImportance);
  const sel = useQuery("cam");
  const one = sel ? shownCams.find((c) => c.id === sel) : undefined;
  const alertOf = (id: string) => alerts.find((a) => a.camera_id === id);
  const view = one ? "one" : "grid";
  const live = shownCams.filter((c) => c.running);
  const off = shownCams.filter((c) => !c.running);

  return (
    <>
      <ConnNote />
      <div className="row cam-tools" {...anim(0)}>
        <BlurSwitch />
        <span className="sp" />
        <span className="t3 s12 note-priv">Fără recunoaștere facială. Nimic nu se salvează.</span>
        <Seg
          label="Afișarea"
          value={view}
          onChange={(v) => setQuery("cam", v === "grid" ? null : (one ?? shownCams.find((c) => c.running) ?? shownCams[0])?.id ?? null)}
          items={[
            {
              id: "grid",
              label: (
                <>
                  <LayoutGrid size={14} strokeWidth={1.75} />
                  Grilă
                </>
              ),
            },
            {
              id: "one",
              label: (
                <>
                  <Square size={14} strokeWidth={1.75} />O cameră
                </>
              ),
            },
          ]}
        />
      </div>

      {one ? (
        <>
          <div className="cam-pick" role="group" aria-label="Alege camera" {...anim(1)}>
            {shownCams.map((c) => {
              const a = alertOf(c.id);
              return (
                <button key={c.id} type="button" className="btn btn-sm" aria-pressed={c.id === one.id} onClick={() => setQuery("cam", c.id)}>
                  {a ? <Dot tone={SEV_DOT[a.severity]} /> : !c.running && <Dot tone="grey" />}
                  <b className="fw6">{camLabel(c.id)}</b>
                  <span className="t3">{c.public_name || c.name}</span>
                </button>
              );
            })}
          </div>
          <div className="card cam cam-one" {...anim(2)}>
            <CamHead c={one} label={camLabel(one.id)} alert={alertOf(one.id)} />
            <div className="cam-img">
              <CamVideo key={one.id} id={one.id} running={one.running} alt={`${camLabel(one.id)}, ${one.public_name || one.name}: imaginea camerei, cu chenare și zone`} />
            </div>
            <CamFoot alert={alertOf(one.id)} text={summary(one, latest)}>
              {thirdParty(one) && <span className="t3 s12 credit">{thirdParty(one)}</span>}
              {one.running && <RestartClip key={one.id} id={one.id} />}
              <button type="button" className="btn btn-sm" onClick={() => setQuery("cam", null)}>
                <Minimize2 size={12} strokeWidth={2} />
                Micșorează
              </button>
            </CamFoot>
          </div>
        </>
      ) : (
        <>
          <div className="cams">
            {live.map((c, i) => {
              const a = alertOf(c.id);
              const credit = thirdParty(c);
              const long = footText(a, summary(c, latest)).length > 24; // butonul rămâne doar cu iconița
              return (
                <div key={c.id} className="card cam" {...anim(1 + i)}>
                  <CamHead c={c} label={camLabel(c.id)} alert={a} />
                  <div className="cam-img">
                    <CamVideo id={c.id} alt={`${camLabel(c.id)}, ${c.public_name || c.name}: imaginea camerei, cu chenare și zone`} />
                    {credit && <span className="cam-credit">{credit}</span>}
                  </div>
                  <CamFoot alert={a} text={summary(c, latest)}>
                    <button
                      type="button"
                      className={long ? "btn btn-sm btn-ic" : "btn btn-sm"}
                      onClick={() => setQuery("cam", c.id)}
                      aria-label={`Mărește ${camLabel(c.id)}`}
                      title="Mărește"
                    >
                      <Maximize2 size={12} strokeWidth={2} />
                      {!long && "Mărește"}
                    </button>
                  </CamFoot>
                </div>
              );
            })}
          </div>
          {off.length > 0 && (
            <div className="card cams-off" {...anim(1 + live.length)}>
              <span className="hd-t">
                Oprite acum <span className="t3 fw5">· {off.length}</span>
              </span>
              {off.map((c) => {
                const a = alertOf(c.id);
                return (
                  <button key={c.id} type="button" className="co" onClick={() => setQuery("cam", c.id)}>
                    <Dot tone={a ? SEV_DOT[a.severity] : "grey"} />
                    <b className="fw6">{camLabel(c.id)}</b>
                    <span className="t3">{c.public_name || c.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </>
  );
}

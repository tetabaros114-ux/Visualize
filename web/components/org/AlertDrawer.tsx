"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, EyeOff, Eye, Send, Video, X } from "@/components/icons";
import { engineLocalUrl } from "@/lib/engine";
import {
  NEXT,
  SEV_WORD,
  STATUS_WORD,
  durationNow,
  formatDuration,
  hhmmss,
  kindWord,
  setAlertStatus,
  thresholdOf,
  type Alert,
  type AlertStatus,
} from "@/lib/alerts";
import { useNow } from "@/lib/engine";
import { REPLAY_BASE, REPLAY } from "@/lib/replay";
import { useWhere } from "./AlertsPanel";
import { SevTile } from "./bits";
import Odo from "./Odo";

/* Detaliul unei alerte (panoul din dreapta, din machetă): captura, câteva fapte, pașii prin care a
   trecut și butoanele care îi schimbă starea în engine (POST /alerts/{id}/status). */

const captureSrc = (sid: string) => (REPLAY ? `${REPLAY_BASE}/ops/capture/${sid}` : `${engineLocalUrl()}/ops/capture/${encodeURIComponent(sid)}`);

/** Ce a văzut regula, într-un rând (pasul „Detectată”). */
function reason(a: Alert) {
  const th = thresholdOf(a);
  if (a.kind === "fall") return th != null ? `trunchi orizontal, nemișcat peste ${th} s` : "trunchi orizontal, nemișcat";
  if (a.kind === "restricted") return th != null ? `în zona interzisă peste ${th} s` : "o persoană în zona interzisă";
  if (a.kind === "crowd") return "densitate peste pragul roșu";
  if (a.kind === "agitation") return "mișcare mult peste obișnuit";
  if (a.kind === "camera_down") return "camera nu mai trimite imagini";
  return "";
}

const durLabel = (a: Alert) => (a.kind === "fall" ? "Întins de" : a.kind === "restricted" ? "În zonă de" : "Durata");

function Capture({ a }: { a: Alert }) {
  const [failed, setFailed] = useState<string | null>(null);
  const sid = a.snapshot_id;
  const ok = sid && failed !== sid;
  return (
    <div className="cap">
      {ok ? (
        // captura stă doar în memoria engine-ului; se cere direct de la el (doar de pe calculatorul echipei)
        // eslint-disable-next-line @next/next/no-img-element
        <img src={captureSrc(sid)} alt={`Captura alertei: ${kindWord(a)}`} onError={() => setFailed(sid)} />
      ) : (
        <div className="cam-off">
          <EyeOff size={22} strokeWidth={1.75} />
          {sid ? "Captura se vede doar pe calculatorul echipei de siguranță." : "Alerta nu are captură."}
        </div>
      )}
      {ok && <span className="ov" style={{ right: 16, top: 16 }}>Captură în memorie · nu se salvează</span>}
    </div>
  );
}

const STEPS: AlertStatus[] = ["seen", "team_sent", "resolved"];

function Timeline({ a }: { a: Alert }) {
  const at = (s: AlertStatus) => a.history.findLast((h) => h.status === s);
  const fa = a.status === "false_alarm" ? at("false_alarm") : undefined;
  const steps = fa ? [...STEPS.filter((s) => at(s)), "false_alarm" as const] : STEPS;
  const firstOpen = steps.find((s) => !at(s));
  return (
    <div className="tl">
      <div className="tl-r">
        <span className="tl-d done" />
        <div>
          <b>Detectată</b>
          <div className="m">
            {hhmmss(a.ts)}
            {reason(a) && ` · ${reason(a)}`}
          </div>
        </div>
      </div>
      {steps.map((s) => {
        const h = at(s);
        const next = !a.closed && s === firstOpen;
        return (
          <div className="tl-r" key={s}>
            <span className={`tl-d ${h ? "done" : next ? "next" : ""}`} />
            <div>
              <b className={h || next ? "" : "t3"}>{STATUS_WORD[s]}</b>
              {h ? (
                <div className="m">
                  {hhmmss(h.ts)}
                  {h.by && ` · ${h.by}`}
                </div>
              ) : (
                next && <div className="m">{s === "seen" ? "așteaptă un om din echipă" : "următorul pas"}</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AlertDrawer({ a, onClose }: { a: Alert; onClose: () => void }) {
  const now = useNow(1000);
  const where = useWhere()(a);
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const th = thresholdOf(a);
  const dur = durationNow(a, now);
  const next = NEXT[a.status];

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  const act = (s: AlertStatus) => {
    setBusy(true);
    setAlertStatus(a.id, s).finally(() => setBusy(false));
  };
  const btn = (s: AlertStatus, icon: React.ReactNode, extra = "") => (
    <button
      type="button"
      className={`btn btn-lg ${s === next ? "btn-p" : ""} ${extra}`}
      disabled={busy || a.status === s}
      aria-pressed={a.status === s}
      onClick={() => act(s)}
    >
      {icon}
      {STATUS_WORD[s]}
    </button>
  );

  const facts: { l: string; v: React.ReactNode }[] = [
    {
      l: durLabel(a),
      v:
        dur < 60 ? (
          <>
            <Odo value={String(dur)} delay={300} /> s
          </>
        ) : (
          formatDuration(dur)
        ),
    },
  ];
  if (th != null) facts.push({ l: "Prag", v: `${th} s` });
  else if (a.confidence != null) facts.push({ l: "Încredere", v: `${Math.round(a.confidence * 100)}%` });
  facts.push({ l: "Detectată", v: hhmmss(a.ts) }, { l: "Camera", v: where.cam });

  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden />
      <div ref={box} className="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-title" tabIndex={-1}>
        <div className="row" style={{ gap: 24 }}>
          <SevTile sev={a.severity} lg done={a.status === "resolved"} ping={a.status === "new" && a.severity === "critical"} />
          <div className="sp" style={{ minWidth: 0 }}>
            <div className="nt-h">
              {SEV_WORD[a.severity]} · {hhmmss(a.ts)} · {where.cam}
            </div>
            <div className="dr-t" id="dr-title">
              {kindWord(a)} la {where.zone}
            </div>
          </div>
          <button type="button" className="ib" aria-label="Închide detaliul" onClick={onClose}>
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>
        <Capture a={a} />
        <div className="facts" style={{ "--n": facts.length } as React.CSSProperties}>
          {facts.map((f) => (
            <div key={f.l}>
              <div className="l">{f.l}</div>
              <div className="v">{f.v}</div>
            </div>
          ))}
        </div>
        <Timeline a={a} />
        <span className="sp" />
        <div className="row dr-acts">
          {btn("seen", <Eye size={16} strokeWidth={2} />)}
          {btn("team_sent", <Send size={15} strokeWidth={1.75} />)}
          {btn("resolved", <Check size={15} strokeWidth={2} />)}
          <span className="sp" />
          {btn("false_alarm", null, "btn-g")}
        </div>
        <div className="row" style={{ gap: 16 }}>
          <Link className="lnk" href={`/ops/camere?cam=${encodeURIComponent(a.camera_id)}`}>
            <Video size={16} strokeWidth={1.75} />
            Vezi camera
          </Link>
          <span className="sp" />
          <span className="note">Alerta cere verificarea unui om, nu e un diagnostic.</span>
        </div>
      </div>
    </>
  );
}

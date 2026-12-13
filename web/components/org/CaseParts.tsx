"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight } from "@/components/icons";
import { useCameras } from "@/lib/engine";
import type { CaseCredit, CasePart } from "@/lib/cases";

/* Piesele de client ale paginii /cazuri: video-ul adnotat (fără sunet, pornește la click, se repetă)
   și butonul „Vezi live”, care apare doar dacă acea cameră rulează acum (din /cameras; în replay, din
   camerele înregistrate). */

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

type VideoProps = { src: string; poster: string | null; label: string; parts?: CasePart[]; credits?: CaseCredit[] };

export function CaseVideo({ src, poster, label, parts = [], credits = [] }: VideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [part, setPart] = useState(-1);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => setPlaying(false));
    else v.pause();
  };
  /** Sare la începutul unei părți a video-ului și îl pornește. */
  const seek = (p: CasePart) => {
    const v = ref.current;
    if (!v) return;
    v.currentTime = p.from;
    void v.play().catch(() => setPlaying(false));
  };
  const onTime = () => {
    const t = ref.current?.currentTime ?? 0;
    setPart(parts.findIndex((p) => t >= p.from && t < p.to));
  };
  return (
    <>
    <div className="cz-video">
      <video
        ref={ref}
        src={poster ? src : `${src}#t=0.1`}
        poster={poster ?? undefined}
        muted
        loop
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={parts.length ? onTime : undefined}
        onClick={toggle}
        aria-label={label}
      />
      <button type="button" className={`cz-play ${playing ? "on" : ""}`} onClick={toggle} aria-label={playing ? `Oprește video-ul: ${label}` : `Pornește video-ul: ${label}`}>
        {playing ? (
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
            <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" />
          </svg>
        )}
      </button>
    </div>
    {(parts.length > 1 || credits.length > 0) && (
      <div className="cz-cap">
        {parts.length > 1 && (
          <div className="cz-parts" role="group" aria-label="Părțile video-ului">
            {parts.map((p, i) => (
              <button key={p.from} type="button" className={i === part ? "on" : ""} onClick={() => seek(p)} aria-pressed={i === part}>
                <span>{clock(p.from)}</span>
                {p.what}
              </button>
            ))}
          </div>
        )}
        {credits.map((c) => (
          <p key={c.text} className="cz-credit">
            {c.what ? `${cap(c.what)}: ` : "Credit: "}
            {c.text}
          </p>
        ))}
      </div>
    )}
    </>
  );
}

export function CaseLive({ cameraId, href }: { cameraId: string | null; href: string | null }) {
  const cams = useCameras(10000);
  const running = !!cameraId && cams.some((c) => c.id === cameraId && c.running);
  if (!running || !href) return null;
  return (
    <Link href={href} className="btn btn-p">
      Vezi live <ArrowRight size={16} strokeWidth={1.75} />
    </Link>
  );
}

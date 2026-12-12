"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight } from "@/components/icons";
import { useCameras } from "@/lib/engine";

/* Piesele de client ale paginii /cazuri: video-ul adnotat (fără sunet, pornește la click, se repetă)
   și butonul „Vezi live”, care apare doar dacă acea cameră rulează acum (din /cameras; în replay, din
   camerele înregistrate). */

export function CaseVideo({ src, poster, label }: { src: string; poster: string | null; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => setPlaying(false));
    else v.pause();
  };
  return (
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

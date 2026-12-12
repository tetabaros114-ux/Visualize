"use client";

import { useEffect, useRef } from "react";
import { engineUrl } from "@/lib/engine";
import { REPLAY, attachReplayVideo, replayPosterSrc, replayVideoSrc } from "@/lib/replay";

/** Fluxul unei camere, cu chenare și zone. Live: MJPEG-ul engine-ului într-un <img>. În replay
 *  (NEXT_PUBLIC_REPLAY=1): video-ul înregistrat, în buclă, ținut sincron cu evenimentele de ceasul
 *  camerei din lib/replay.ts. Pagina îl folosește la fel în ambele cazuri. */
export default function VideoTile({ camera, alt, className }: { camera: string; alt: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (REPLAY && ref.current) return attachReplayVideo(ref.current, camera);
  }, [camera]);

  if (REPLAY) {
    return (
      <video
        ref={ref}
        src={replayVideoSrc(camera)}
        poster={replayPosterSrc(camera)}
        muted
        loop
        playsInline
        autoPlay
        preload="auto"
        aria-label={alt}
        className={className}
      />
    );
  }
  // MJPEG: browserul îl afișează direct într-un <img>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`${engineUrl()}/video/${camera}`} alt={alt} className={className} />;
}

"use client";

import { useState } from "react";
import { CameraOff, EyeOff } from "@/components/icons";
import VideoTile from "@/components/VideoTile";
import { engineUrl } from "@/lib/engine";
import { REPLAY } from "@/lib/replay";

/** Imaginea reală a unei camere (MJPEG-ul engine-ului, cu chenare și zone; în replay, video-ul
 *  înregistrat). Dacă fluxul nu se poate deschide (de exemplu camerele cu oameni reali, oprite pe
 *  linkul public), apare un mesaj în loc de o imagine stricată. */
export default function CamVideo({ id, alt, running = true }: { id: string; alt: string; running?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!running)
    return (
      <div className="cam-off">
        <CameraOff size={22} strokeWidth={1.75} />
        Camera nu rulează acum.
      </div>
    );
  if (REPLAY) return <VideoTile camera={id} alt={alt} />;
  if (failed)
    return (
      <div className="cam-off">
        <EyeOff size={22} strokeWidth={1.75} />
        Imaginea nu e disponibilă pe acest ecran.
        <br />
        Cifrele rămân live.
      </div>
    );
  // MJPEG: browserul îl afișează direct într-un <img>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`${engineUrl()}/video/${id}`} alt={alt} onError={() => setFailed(true)} />;
}

"use client";

import { useState } from "react";
import { setBlur, useEngine } from "@/lib/engine";

type CamStatus = { blur_on?: boolean; blur_available?: boolean };

/** Comutatorul „Blur” (implicit oprit): blur pe capete + blur ușor pe tot cadrul, în fluxul video
 *  al camerelor cu oameni reali. Starea vine de la engine (evenimentele de stare ale camerelor),
 *  deci toate ecranele deschise o văd la fel. `dark` = pe fundal graphite (/ops). */
export default function BlurToggle({ dark = false }: { dark?: boolean }) {
  const { connected, latest } = useEngine();
  const [busy, setBusy] = useState(false);
  const cams = Object.values(latest)
    .filter((e) => e.module === "camera" && (e.data as CamStatus).blur_available)
    .map((e) => e.data as CamStatus);
  const available = connected && cams.length > 0;
  const on = cams.some((c) => c.blur_on);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={!available || busy}
      title={available ? "Blur pe capete + blur ușor pe tot cadrul, la camerele cu oameni reali" : "Nicio cameră cu oameni reali nu rulează"}
      onClick={() => {
        setBusy(true);
        setBlur(!on).finally(() => setBusy(false));
      }}
      className={`inline-flex items-center gap-3 rounded-full px-4 py-2 text-sm font-medium transition-opacity disabled:opacity-50 ${
        dark ? "bg-white/10 text-polar" : "bg-white text-graphite"
      }`}
    >
      <span>Blur</span>
      <span aria-hidden className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-electric" : dark ? "bg-white/25" : "bg-axis"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span className={dark ? "text-polar/70" : "text-muted"}>{on ? "pornit" : "oprit"}</span>
    </button>
  );
}

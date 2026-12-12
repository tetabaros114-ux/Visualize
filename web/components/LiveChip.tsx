"use client";

import LiveDot from "@/components/LiveDot";
import { GLASS_DARK } from "@/components/vz";
import { useCameras, useEngine } from "@/lib/engine";

/** Pastila de sticlă de deasupra titlului (pagina de start): starea sistemului, cu cifrele îngroșate
 *  într-o propoziție atenuată. Câte camere rulează vine din GET /cameras. */
export default function LiveChip() {
  const { connected } = useEngine();
  const cams = useCameras(5000);
  const running = cams.filter((c) => c.running).length;
  const live = connected && running > 0;

  return (
    <p role="status" className={`inline-flex items-center gap-2.5 px-4 py-2 text-[13px] text-polar/70 ${GLASS_DARK} rounded-full`}>
      <LiveDot live={live} />
      {live ? (
        <>
          <span className="font-semibold tracking-[0.08em] text-polar">LIVE</span>
          <span aria-hidden className="text-polar/30">·</span>
          <span>
            <b className="font-semibold text-polar tabular-nums">{running}</b> {running === 1 ? "cameră procesată" : "camere procesate"} acum
          </span>
          <span aria-hidden className="hidden text-polar/30 sm:inline">·</span>
          <span className="hidden sm:inline">
            la viteză reală
          </span>
        </>
      ) : (
        <span>{connected ? "Nicio cameră nu rulează acum" : "Se conectează la sistem…"}</span>
      )}
    </p>
  );
}

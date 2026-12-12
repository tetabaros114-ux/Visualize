"use client";

import { useState } from "react";
import BlurToggle from "@/components/BlurToggle";
import { engineUrl, restartCamera, useCameras, useEngine } from "@/lib/engine";

export default function LivePage() {
  const { latest } = useEngine();
  const cameras = useCameras();
  const running = cameras.filter((c) => c.running);
  const [picked, setPicked] = useState<string | null>(null);
  const camId = picked ?? running[0]?.id ?? "cam_queue_many";
  const cam = cameras.find((c) => c.id === camId);
  const status = latest[`camera|${camId}|`]?.data as
    | { people: number; proc_fps: number; pos_s: number }
    | undefined;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-electric">Camere</p>
          <h1 className="mt-1 text-3xl font-semibold">Ce vede sistemul acum</h1>
          <p className="text-sm text-muted">Clipuri înregistrate, rulate la viteză reală · YOLO26 + ByteTrack · zonele și liniile desenate</p>
        </div>
        <BlurToggle />
      </header>

      {running.length > 1 && (
        <nav className="flex flex-wrap gap-2">
          {running.map((c) => (
            <button
              key={c.id}
              onClick={() => setPicked(c.id)}
              className={`rounded-full px-4 py-1.5 text-sm ${c.id === camId ? "bg-graphite font-semibold text-white" : "bg-white text-muted"}`}
            >
              {c.name}
            </button>
          ))}
        </nav>
      )}

      <section className="grid gap-6 md:grid-cols-[1fr_16rem]">
        <div className="overflow-hidden rounded-[20px] bg-graphite">
          {/* MJPEG: browserul îl afișează direct într-un <img> */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={camId}
            src={`${engineUrl()}/video/${camId}`}
            alt={`Fluxul camerei ${camId}`}
            className="block h-auto w-full"
          />
        </div>

        <aside className="flex flex-col gap-4">
          <div className="rounded-[20px] bg-white p-5">
            <div className="text-sm text-muted">Oameni în cadru</div>
            <div className="text-7xl font-semibold">{status?.people ?? "–"}</div>
          </div>
          <dl className="grid grid-cols-2 gap-2 rounded-[20px] bg-white p-4 text-sm">
            <dt className="text-muted">Cameră</dt>
            <dd className="font-mono">{camId}</dd>
            <dt className="text-muted">Cadre/s</dt>
            <dd className="tabular-nums">{status?.proc_fps ?? "–"}</dd>
            <dt className="text-muted">Poziție clip</dt>
            <dd className="tabular-nums">{status ? `${status.pos_s.toFixed(1)} s` : "–"}</dd>
          </dl>
          <button
            onClick={() => restartCamera(camId)}
            className="rounded-full bg-electric px-4 py-2 text-sm font-semibold text-white"
          >
            Repornește clipul
          </button>
          {cam?.error && <p className="text-sm text-critical-ink">{cam.error}</p>}
          {cam?.credit && <p className="text-xs text-muted">{cam.credit}</p>}
        </aside>
      </section>
    </main>
  );
}

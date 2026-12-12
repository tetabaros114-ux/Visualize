"use client";

import { useState } from "react";
import { engineUrl, restartCamera, useCameras, useEngine } from "@/lib/engine";

export default function LivePage() {
  const { connected, latest } = useEngine();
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
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">VISUALIZE</h1>
          <p className="text-sm opacity-70">Cameră → YOLO26 + ByteTrack → oameni în cadru, în timp real</p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-sm ${connected ? "bg-green-600/20 text-green-500" : "bg-red-600/20 text-red-500"}`}
        >
          {connected ? "engine conectat" : "engine deconectat"}
        </span>
      </header>

      {running.length > 1 && (
        <nav className="flex flex-wrap gap-2">
          {running.map((c) => (
            <button
              key={c.id}
              onClick={() => setPicked(c.id)}
              className={`rounded-md border px-3 py-1 text-sm ${c.id === camId ? "border-current font-semibold" : "opacity-60"}`}
            >
              {c.name}
            </button>
          ))}
        </nav>
      )}

      <section className="grid gap-6 md:grid-cols-[1fr_16rem]">
        <div className="overflow-hidden rounded-xl bg-black">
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
          <div className="rounded-xl border border-current/15 p-5">
            <div className="text-sm opacity-70">Oameni în cadru</div>
            <div className="text-7xl font-bold tabular-nums">{status?.people ?? "–"}</div>
          </div>
          <dl className="grid grid-cols-2 gap-2 rounded-xl border border-current/15 p-4 text-sm">
            <dt className="opacity-70">Cameră</dt>
            <dd className="font-mono">{camId}</dd>
            <dt className="opacity-70">Cadre/s</dt>
            <dd className="tabular-nums">{status?.proc_fps ?? "–"}</dd>
            <dt className="opacity-70">Poziție clip</dt>
            <dd className="tabular-nums">{status ? `${status.pos_s.toFixed(1)} s` : "–"}</dd>
          </dl>
          <button
            onClick={() => restartCamera(camId)}
            className="rounded-md bg-foreground px-4 py-2 text-sm font-semibold text-background"
          >
            Repornește clipul
          </button>
          {cam?.error && <p className="text-sm text-red-500">{cam.error}</p>}
          {cam?.credit && <p className="text-xs opacity-60">{cam.credit}</p>}
        </aside>
      </section>
    </main>
  );
}

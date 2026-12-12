"use client";

import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { engineLocalUrl } from "@/lib/engine";

const noopSubscribe = () => () => {};
const NAMES = ["Ușor", "Mediu", "Mai puternic"];

export default function BlurCompare() {
  const params = useSearchParams();
  const camera = params.get("camera") ?? "cam_queue_demo";
  const levels = (params.get("levels") ?? "0.002,0.0035,0.005").split(",").map(Number).filter((v) => v >= 0);
  const [t, setT] = useState(Number(params.get("t") ?? 25));
  const [tInput, setTInput] = useState(String(params.get("t") ?? 25));
  // imaginile se cer doar în browser (engine-ul e pe același host, portul 8000)
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  return (
    <main className="flex min-h-screen w-full flex-col gap-5 bg-graphite p-5 text-polar">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="text-xl font-semibold">
          Blurul din fluxul afișat · <span className="font-mono">{camera}</span>
        </h1>
        <form
          className="flex items-center gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            setT(Number(tInput) || 0);
          }}
        >
          <label htmlFor="t">secunda</label>
          <input id="t" value={tInput} onChange={(e) => setTInput(e.target.value)}
            className="w-24 rounded border border-current/30 bg-transparent px-2 py-1" />
          <button className="rounded border border-current/30 px-2 py-1">Încarcă cadrul</button>
        </form>
        <p className="text-sm opacity-70">
          Capul fiecărui om detectat are blur puternic; restul cadrului are blurul ușor de mai jos. Imaginile sunt la
          mărimea și calitatea fluxului și nu se salvează pe disc.
        </p>
      </header>
      {levels.map((lv, i) => (
        <figure key={lv} className="flex flex-col gap-2">
          <figcaption className="text-sm">
            <b>{NAMES[i] ?? `Nivel ${i + 1}`}</b> · <span className="font-mono">blur_light_sigma = {lv}</span> ·{" "}
            {(lv * 100).toFixed(2).replace(".", ",")}% din lățimea cadrului (≈ {(lv * 1920).toFixed(1).replace(".", ",")} px la 1920)
          </figcaption>
          {mounted && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`${engineLocalUrl()}/frame/${camera}?t=${t}&light=${lv}&stream=1`}
              alt={`Cadrul de la ${t} s cu blur ușor ${lv}`}
              className="block h-auto w-full max-w-[1280px] rounded-lg"
            />
          )}
        </figure>
      ))}
    </main>
  );
}

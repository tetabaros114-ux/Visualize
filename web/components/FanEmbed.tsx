"use client";

import { useEffect, useRef, useState } from "react";
import FanWidget from "@/components/FanWidget";

/** Mesajele trimise aplicației gazdă (fereastra părinte a iframe-ului). */
export const WIDGET_MSG = "visualize-widget";
export type WidgetMessage = { source: typeof WIDGET_MSG; type: "height"; view: string; height: number } | { source: typeof WIDGET_MSG; type: "open" };

type Params = { view: "card" | "full"; accent: string; embedded: boolean };

function readParams(): Params {
  const q = new URLSearchParams(window.location.search);
  const accent = (q.get("accent") ?? "").replace(/^#/, "");
  return {
    view: q.get("view") === "card" ? "card" : "full",
    accent: /^[0-9a-f]{6}$/i.test(accent) ? accent : "0e84f2",
    embedded: window.self !== window.top,
  };
}

/** /embed/fan: widget-ul pentru aplicația festivalului.
 *  `?view=card` = cardul (4.1), `?view=full` (implicit) = ecranul întreg (4.2), `?accent=rrggbb` = culoarea
 *  festivalului. În iframe fundalul e transparent (îl dă aplicația gazdă), înălțimea se trimite
 *  părintelui (`height`), iar apăsarea pe card îi cere să deschidă ecranul întreg (`open`).
 *  Deschis singur (fără iframe), cardul duce la `?view=full`. */
export default function FanEmbed() {
  const [p, setP] = useState<Params | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setP(readParams()), 0);
    const back = () => setP(readParams()); // înapoi din ecranul întreg, când widget-ul e deschis singur
    window.addEventListener("popstate", back);
    return () => {
      clearTimeout(t);
      window.removeEventListener("popstate", back);
    };
  }, []);

  useEffect(() => {
    if (!p?.embedded || !root.current) return;
    const el = root.current;
    const post = () =>
      window.parent.postMessage({ source: WIDGET_MSG, type: "height", view: p.view, height: Math.ceil(el.getBoundingClientRect().height) } satisfies WidgetMessage, "*");
    const ro = new ResizeObserver(post);
    ro.observe(el);
    post();
    return () => ro.disconnect();
  }, [p]);

  if (!p) return null;

  const open = () => {
    if (p.embedded) window.parent.postMessage({ source: WIDGET_MSG, type: "open" } satisfies WidgetMessage, "*");
    else {
      window.history.pushState(null, "", `/embed/fan?view=full&accent=${p.accent}`);
      setP({ ...p, view: "full" });
    }
  };

  return (
    <div className={p.embedded ? "" : "min-h-dvh bg-graphite"}>
      <div ref={root} className={`mx-auto w-full max-w-md ${p.embedded ? (p.view === "card" ? "" : "px-4 pb-4 pt-2") : "p-4"}`}>
        <FanWidget view={p.view} accent={p.accent} onOpen={open} />
      </div>
    </div>
  );
}

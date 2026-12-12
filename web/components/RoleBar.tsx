"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { engineUrl, restartCamera, type CameraInfo } from "@/lib/engine";

export type Role = "fan" | "festival" | "sponsor";

const ROLES: { id: Role; label: string; href: string }[] = [
  { id: "fan", label: "Fan", href: "/fan" },
  { id: "festival", label: "Festival", href: "/ops" },
  { id: "sponsor", label: "Sponsor", href: "/sponsor" },
];

type Status =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "done"; ok: number; total: number }
  | { kind: "error" };

/** Repornește toate camerele care rulează (lista din GET /cameras): clipurile o iau de la `start_s`,
 *  iar totalurile modulelor (plecări, pâlnia standului, media densității) pornesc de la zero. */
async function restartAll(): Promise<{ ok: number; total: number }> {
  const r = await fetch(`${engineUrl()}/cameras`, { cache: "no-store" });
  if (!r.ok) throw new Error(`/cameras: ${r.status}`);
  const active = ((await r.json()) as CameraInfo[]).filter((c) => c.running);
  const res = await Promise.allSettled(active.map((c) => restartCamera(c.id)));
  const ok = res.filter((x) => x.status === "fulfilled" && x.value.ok).length;
  return { ok, total: active.length };
}

function statusText(s: Status) {
  switch (s.kind) {
    case "busy":
      return "Repornesc camerele…";
    case "done":
      if (s.total === 0) return "Nicio cameră nu rulează acum.";
      if (s.ok === s.total) return `Gata: ${s.total} ${s.total === 1 ? "cameră a pornit" : "camere au pornit"} de la început.`;
      return `${s.ok} din ${s.total} camere au repornit. Încearcă din nou pentru restul.`;
    case "error":
      return "Engine-ul nu răspunde. Verifică dacă rulează, apoi încearcă din nou.";
    default:
      return "";
  }
}

/** Bara de sus pentru demo: „Ești în: Fan / Festival / Sponsor” (trecere între experiențe), fraza
 *  „Ce vezi aici” (primită ca parametru) și butonul „Repornește demo-ul”.
 *  Se pune deasupra lui <main>, cât tot ecranul. `dark` = pe paginile cu fundal graphite (/ops). */
export default function RoleBar({
  current,
  whatYouSee,
  dark = false,
}: {
  current: Role;
  whatYouSee: React.ReactNode;
  dark?: boolean;
}) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const t = timer;
    return () => {
      if (t.current) clearTimeout(t.current);
    };
  }, []);

  const restart = async () => {
    if (timer.current) clearTimeout(timer.current);
    setStatus({ kind: "busy" });
    try {
      setStatus({ kind: "done", ...(await restartAll()) });
    } catch {
      setStatus({ kind: "error" });
    }
    timer.current = setTimeout(() => setStatus({ kind: "idle" }), 6000);
  };

  const busy = status.kind === "busy";
  const failed = status.kind === "error" || (status.kind === "done" && status.ok < status.total);

  return (
    <div className={`border-b print:hidden ${dark ? "border-white/10 bg-graphite text-polar" : "border-line bg-glacier text-graphite"}`}>
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2.5 px-6 py-2.5">
        <nav aria-label="Experiența" className="flex items-center gap-2.5">
          <span className="text-sm font-medium">Ești în:</span>
          <div className={`flex rounded-full p-0.5 ${dark ? "bg-white/10" : "bg-white/70 ring-1 ring-graphite/10"}`}>
            {ROLES.map((r) => {
              const active = r.id === current;
              return (
                <Link
                  key={r.id}
                  href={r.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-3.5 py-1 text-sm font-medium transition-colors ${
                    active
                      ? dark
                        ? "bg-polar text-graphite"
                        : "bg-graphite text-white"
                      : dark
                        ? "text-polar/80 hover:bg-white/10 hover:text-polar"
                        : "text-graphite hover:bg-white"
                  }`}
                >
                  {r.label}
                </Link>
              );
            })}
          </div>
        </nav>

        <p className="min-w-0 flex-1 basis-80 text-sm leading-snug">
          <span className="font-semibold">Ce vezi aici: </span>
          <span className={dark ? "text-polar/80" : ""}>{whatYouSee}</span>
        </p>

        <div className="flex items-center">
          {/* mereu în pagină (regiune aria-live); goală nu ocupă loc */}
          <span
            role="status"
            aria-live="polite"
            className={`mr-3 max-w-64 text-right text-xs leading-snug empty:mr-0 ${
              failed ? (dark ? "text-critical" : "text-critical-ink") : dark ? "text-polar/70" : ""
            }`}
          >
            {statusText(status)}
          </span>
          <button
            type="button"
            onClick={restart}
            disabled={busy}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-opacity disabled:opacity-60 ${
              dark ? "bg-arctic text-graphite" : "bg-graphite text-white"
            }`}
          >
            <svg
              viewBox="0 0 16 16"
              className={`size-3.5 ${busy ? "motion-safe:animate-spin" : ""}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" />
            </svg>
            Repornește demo-ul
          </button>
        </div>
      </div>
    </div>
  );
}

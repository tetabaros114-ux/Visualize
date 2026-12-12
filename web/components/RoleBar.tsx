"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "@/components/icons";
import { BTN_SECONDARY_D, BTN_SECONDARY_L, BTN_SIZE, CONTAINER, LABEL } from "@/components/styles";
import { engineUrl, restartCamera, type CameraInfo } from "@/lib/engine";

export type Role = "fan" | "festival" | "sponsor";

/* Trecerea între experiențe e în meniul de sus (Nav); aici doar numele experienței curente. */
const ROLE_TITLE: Record<Role, string> = {
  fan: "Experiența fanului",
  festival: "Experiența festivalului",
  sponsor: "Experiența sponsorului",
};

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

/** Bara de context de sub meniu: experiența curentă, fraza „Ce vezi aici” (primită ca parametru) și
 *  butonul „Repornește demo-ul”. Trecerea Fan / Festival / Sponsor e în meniu (Nav).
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
    <div className={`border-b print:hidden ${dark ? "border-hair-d bg-graphite text-polar" : "border-hair-l bg-white text-graphite"}`}>
      <div className={`${CONTAINER} flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:gap-6`}>
        <p className="min-w-0 flex-1 text-14">
          <span className={`${LABEL} mr-2 ${dark ? "text-fg-2" : "text-muted"}`}>{ROLE_TITLE[current]}</span>
          <span className={dark ? "text-fg-2" : "text-muted"}>{whatYouSee}</span>
        </p>

        <div className="flex items-center gap-3">
          {/* mereu în pagină (regiune aria-live); goală nu ocupă loc */}
          <span
            role="status"
            aria-live="polite"
            className={`max-w-64 text-12 empty:hidden sm:text-right ${
              failed ? (dark ? "text-critical" : "text-critical-ink") : dark ? "text-fg-2" : "text-muted"
            }`}
          >
            {statusText(status)}
          </span>
          <button type="button" onClick={restart} disabled={busy} className={`${dark ? BTN_SECONDARY_D : BTN_SECONDARY_L} ${BTN_SIZE.sm}`}>
            <RotateCcw size={16} className={busy ? "motion-safe:animate-spin [animation-direction:reverse]" : ""} />
            Repornește demo-ul
          </button>
        </div>
      </div>
    </div>
  );
}

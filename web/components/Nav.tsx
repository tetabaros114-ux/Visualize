"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { WifiOff } from "@/components/icons";
import { LiveBadge } from "@/components/ui";
import { CONTAINER, segItem, SEG_L } from "@/components/styles";
import { useEngine } from "@/lib/engine";

/* Meniul ecranelor: logo-ul (color + negru, originalul; pe telefon doar iconița), cele trei experiențe
   ca segment („Ești în”), culisele (/camere) și starea sistemului. */
const EXPERIENCES = [
  { href: "/fan", label: "Fan" },
  { href: "/ops", label: "Festival" },
  { href: "/sponsor", label: "Sponsor" },
];

export function ConnectionBadge({ dark = false }: { dark?: boolean }) {
  const { connected } = useEngine();
  return connected ? (
    <span role="status">
      <LiveBadge live dark={dark} label="Live" />
    </span>
  ) : (
    <span
      role="status"
      className={`inline-flex h-7 items-center gap-2 rounded-full px-3 text-14 font-semibold ${dark ? "bg-white/[0.08] text-polar" : "bg-black/[0.05] text-graphite"}`}
    >
      <i className="sq sm red" aria-hidden />
      <WifiOff size={16} strokeWidth={2} />
      <span className="hidden sm:inline">Fără conexiune</span>
    </span>
  );
}

export default function Nav() {
  const path = usePathname();
  const backstage = path.startsWith("/camere");
  return (
    <header className="border-b border-hair-l bg-white print:hidden">
      <div className={`${CONTAINER} flex h-16 items-center gap-4 sm:gap-6`}>
        {/* spațiul liber din jurul logo-ului ≥ înălțimea iconiței (20 px) */}
        <Link href="/" aria-label="VISUALIZE, pagina de start" className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-electric">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-color-black.svg" alt="VISUALIZE" className="hidden h-5 w-auto sm:block" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/icon-color.svg" alt="VISUALIZE" className="h-6 w-auto sm:hidden" />
        </Link>

        <nav aria-label="Experiențe" className={`${SEG_L} sm:ml-2`}>
          {EXPERIENCES.map((l) => {
            const on = path.startsWith(l.href);
            return (
              <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined} className={segItem(on)}>
                {l.label}
              </Link>
            );
          })}
        </nav>

        <Link
          href="/camere"
          aria-current={backstage ? "page" : undefined}
          className={`hidden text-14 font-semibold transition-colors md:inline ${backstage ? "text-graphite" : "text-muted hover:text-graphite"}`}
        >
          Camere
        </Link>

        <div className="ml-auto">
          <ConnectionBadge />
        </div>
      </div>
    </header>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEngine } from "@/lib/engine";

const LINKS = [
  { href: "/camere", label: "Camere" },
  { href: "/fan", label: "Fan" },
  { href: "/sponsor", label: "Sponsor" },
  { href: "/ops", label: "Siguranță" },
];

export function ConnectionBadge() {
  const { connected } = useEngine();
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium text-graphite ${
        connected ? "bg-polar" : "bg-critical"
      }`}
    >
      <span aria-hidden className={`size-2 rounded-full ${connected ? "bg-good" : "bg-graphite"}`} />
      {connected ? "Sistem conectat" : "Fără conexiune, reîncercăm…"}
    </span>
  );
}

export default function Nav() {
  const path = usePathname();
  return (
    <header className="border-b border-line bg-white print:hidden">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-6 py-3">
        <Link href="/" aria-label="VISUALIZE, pagina principală">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-color-black.svg" alt="VISUALIZE" className="h-7 w-auto" />
        </Link>
        <nav className="flex gap-1">
          {LINKS.map((l) => {
            const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  active ? "bg-graphite text-white" : "text-muted hover:bg-polar hover:text-graphite"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto">
          <ConnectionBadge />
        </div>
      </div>
    </header>
  );
}

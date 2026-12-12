import Link from "next/link";
import { ConnectionBadge } from "@/components/Nav";

/* Pagina de start: logo, fraza VISUALIZE și cele 3 experiențe (fan, festival, sponsor). Fără login.
   Stă la /start până se mută pagina „Camere” de pe / pe /camere; apoi fișierul devine app/page.tsx
   (importurile sunt cu @/, deci merge mutat ca atare). Fără meniu: e în afara grupului (screens).
   Animațiile de intrare folosesc @starting-style (`starting:`) și doar cu motion-safe. */

const EXPERIENCES = [
  {
    href: "/fan",
    eyebrow: "Pentru fani",
    title: "Experiența fanului",
    text: "Cozile la toalete și la mâncare și cât de aglomerat e, direct în aplicația festivalului.",
    icon: (
      <>
        <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
        <path d="M11 18.5h2" />
      </>
    ),
  },
  {
    href: "/ops",
    eyebrow: "Pentru organizator",
    title: "Experiența festivalului",
    text: "Cât de deasă e mulțimea în fiecare zonă, în timp real, pentru echipa de siguranță.",
    icon: <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />,
  },
  {
    href: "/sponsor",
    eyebrow: "Pentru sponsori",
    title: "Experiența sponsorului",
    text: "Câți trec pe lângă stand, câți se opresc, câți intră și cât rămân.",
    icon: <path d="M4 5h16l-6 7.5V19l-4 1.5v-8L4 5z" />,
  },
];

/* Colțurile de vizor (ca chenarele de detecție din flux), în jurul unui element `relative`. */
const CORNERS = [
  "left-0 top-0 border-l-2 border-t-2 rounded-tl-lg",
  "right-0 top-0 border-r-2 border-t-2 rounded-tr-lg",
  "bottom-0 left-0 border-b-2 border-l-2 rounded-bl-lg",
  "bottom-0 right-0 border-b-2 border-r-2 rounded-br-lg",
];

const ENTER = "transition duration-700 ease-out motion-safe:starting:translate-y-4 motion-safe:starting:opacity-0";

export default function StartPage() {
  return (
    <main className="relative isolate flex min-h-dvh flex-1 flex-col overflow-hidden bg-graphite text-polar">
      {/* fundal: lumină Electric Blue + o rețea fină de puncte care se stinge spre jos */}
      <div aria-hidden className="pointer-events-none absolute -right-40 -top-56 -z-10 size-[44rem] rounded-full bg-electric/25 blur-[140px]" />
      <div aria-hidden className="pointer-events-none absolute -bottom-64 -left-40 -z-10 size-[36rem] rounded-full bg-arctic/10 blur-[140px]" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          backgroundImage: "radial-gradient(rgba(245,245,247,0.09) 1px, transparent 1px)",
          backgroundSize: "26px 26px",
          maskImage: "linear-gradient(to bottom, black 0%, transparent 75%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 0%, transparent 75%)",
        }}
      />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-6 pb-8 pt-8 lg:gap-14">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-color-white.svg" alt="VISUALIZE" className="h-8 w-auto md:h-9" />
          <ConnectionBadge />
        </header>

        <section aria-labelledby="titlu" className="grid items-end gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-12">
          <div className="relative -ml-5 justify-self-start px-5 py-4 md:-ml-9 md:px-9 md:py-7">
            {CORNERS.map((c, i) => (
              <span
                key={i}
                aria-hidden
                className={`absolute size-6 border-arctic transition duration-1000 ease-out motion-safe:starting:scale-125 motion-safe:starting:opacity-0 md:size-9 ${c}`}
              />
            ))}
            <h1 id="titlu" className="text-[2.5rem] font-semibold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
              <span className={`block text-polar/55 ${ENTER}`}>Camerele văd tot.</span>
              <span className={`block delay-150 ${ENTER}`}>
                <span className="text-arctic">VISUALIZE</span> se uită
                <br className="hidden sm:block" /> în locul oamenilor.
              </span>
            </h1>
          </div>
          <p className={`max-w-2xl text-lg leading-relaxed text-polar/70 delay-300 lg:pb-7 ${ENTER}`}>
            Transformăm imaginile camerelor în cifre: cât de lungă e coada, cât de aglomerat e, câți oameni se opresc
            la un stand. Fără recunoaștere facială, fără video salvat.
          </p>
        </section>

        <section aria-labelledby="experiente" className="flex flex-col gap-5">
          <h2 id="experiente" className="text-sm font-semibold uppercase tracking-wide text-polar/60">
            Alege din ce rol vezi demo-ul
          </h2>
          <ul className="grid gap-4 md:grid-cols-3 md:gap-5">
            {EXPERIENCES.map((e, i) => (
              <li key={e.href} className={ENTER} style={{ transitionDelay: `${400 + i * 120}ms` }}>
                <Link
                  href={e.href}
                  className="group relative flex h-full flex-col gap-5 rounded-[28px] bg-white/[0.04] p-6 ring-1 ring-white/10 transition-colors duration-200 hover:bg-white/[0.08] hover:ring-white/20 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-arctic"
                >
                  {/* la hover cardul primește chenarul de detecție */}
                  {CORNERS.map((c, j) => (
                    <span
                      key={j}
                      aria-hidden
                      className={`absolute size-7 scale-110 border-electric opacity-0 transition duration-200 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100 ${c}`}
                    />
                  ))}
                  <div className="flex items-start justify-between">
                    <span className="grid size-12 place-items-center rounded-2xl bg-arctic/10 text-arctic">
                      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        {e.icon}
                      </svg>
                    </span>
                    <span aria-hidden className="font-mono text-sm text-polar/35">
                      0{i + 1}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-2">
                    <p className="text-sm font-semibold uppercase tracking-wide text-arctic">{e.eyebrow}</p>
                    <h3 className="text-2xl font-semibold leading-tight md:text-[1.7rem]">{e.title}</h3>
                    <p className="leading-relaxed text-polar/70">{e.text}</p>
                  </div>
                  <span className="inline-flex items-center gap-2 font-medium text-polar">
                    Deschide
                    <svg viewBox="0 0 24 24" className="size-5 transition-transform duration-200 group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <footer className="mt-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-white/10 pt-5 text-sm text-polar/60">
          <p>Demo pe clipuri înregistrate, rulate la viteză reală și procesate live, ca niște camere.</p>
          <Link href="/camere" className="font-medium text-polar/80 underline-offset-4 hover:text-polar hover:underline">
            În culise: ce văd camerele →
          </Link>
        </footer>
      </div>
    </main>
  );
}

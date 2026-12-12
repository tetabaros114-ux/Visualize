import Link from "next/link";
import LiveChip from "@/components/LiveChip";
import Spotlight from "@/components/Spotlight";
import { ARROW, BTN_PRIMARY_DARK, BTN_SECONDARY_DARK, CARD_DARK, EASE, EYEBROW, GLASS_DARK, SIZE } from "@/components/vz";

/* Pagina de start (/): ce e VISUALIZE în 10 secunde și cele 3 experiențe (fan, festival, sponsor).
   Fără login. Fără meniul ecranelor: e în afara grupului (screens). Pagina „Camere” e la /camere.
   Designul urmează design/DESIGN_RULES.md (meniu-pastilă, titlu cu litere care urcă, carduri de
   sticlă cu lanternă, pași numerotați); conținutul urmează specificația 5.1. */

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

const STEPS = [
  {
    title: "Camera filmează",
    text: "Orice cameră cu flux video: la cozi, la standuri, deasupra mulțimii. Clipul sau fluxul RTSP intră la fel.",
    icon: (
      <>
        <rect x="2.5" y="6" width="13" height="12" rx="2.5" />
        <path d="M15.5 10.5l5-3v9l-5-3" />
      </>
    ),
  },
  {
    title: "YOLO recunoaște oamenii",
    text: "Modelul găsește fiecare om din cadru, iar regulile pe zone îi numără: la coadă, în fața standului, pe metru pătrat.",
    icon: (
      <>
        <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
        <circle cx="12" cy="9.5" r="2.5" />
        <path d="M8 17c.6-2.3 2.1-3.5 4-3.5s3.4 1.2 4 3.5" />
      </>
    ),
  },
  {
    title: "Cifre și alerte",
    text: "Mai departe pleacă doar cifrele: în aplicația festivalului, la echipa de siguranță și în raportul sponsorului.",
    icon: <path d="M4 19V11M10 19V5M16 19v-6M22 19H2" />,
  },
];

const PRIVACY = ["Fără recunoaștere facială", "Fără video salvat", "Doar cifre pe ecranele publice"];

/* Colțurile de vizor (chenarul de detecție) în jurul titlului. */
const CORNERS = [
  "left-0 top-0 border-l-2 border-t-2 rounded-tl-lg",
  "right-0 top-0 border-r-2 border-t-2 rounded-tr-lg",
  "bottom-0 left-0 border-b-2 border-l-2 rounded-bl-lg",
  "bottom-0 right-0 border-b-2 border-r-2 rounded-br-lg",
];

/** Intrare: urcă și apare. Doar cu motion-safe (cu „reduce motion” totul e pe loc). */
const ENTER = `transition-[opacity,translate] duration-700 ${EASE} motion-safe:starting:translate-y-4 motion-safe:starting:opacity-0`;

/** Titlu cu literele care urcă din jos una după alta (25 ms). Cititoarele de ecran citesc textul întreg. */
function RevealLine({ text, startMs, className = "" }: { text: string; startMs: number; className?: string }) {
  let i = 0;
  return (
    <span aria-hidden className={`block ${className}`}>
      {text.split(" ").map((word, w) => (
        <span key={w} className="inline-block whitespace-nowrap">
          {[...word].map((ch) => {
            const delay = startMs + 25 * i++;
            return (
              <span
                key={i}
                className={`inline-block transition-[opacity,translate] duration-700 ease-[cubic-bezier(0.19,1,0.22,1)] motion-safe:starting:translate-y-[0.6em] motion-safe:starting:opacity-0`}
                style={{ transitionDelay: `${delay}ms` }}
              >
                {ch}
              </span>
            );
          })}
          {w < text.split(" ").length - 1 && <span className="inline-block">&nbsp;</span>}
        </span>
      ))}
    </span>
  );
}

function Icon({ children, className = "size-6" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

const Arrow = ({ down = false }: { down?: boolean }) => (
  <svg viewBox="0 0 24 24" className={`size-[18px] ${down ? "" : ARROW}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={down ? "M12 5v14M6 13l6 6 6-6" : "M5 12h14M13 6l6 6-6 6"} />
  </svg>
);

export default function StartPage() {
  return (
    <div className="relative isolate flex min-h-dvh flex-1 flex-col overflow-x-clip bg-graphite text-polar">
      <style href="vz-start-drift" precedence="default">{`
        @keyframes vz-drift-a { 0% { transform: translate(0,0) scale(1) } 50% { transform: translate(-5%,6%) scale(1.08) } 100% { transform: translate(4%,-3%) scale(.95) } }
        @keyframes vz-drift-b { 0% { transform: translate(0,0) scale(1) } 100% { transform: translate(7%,-6%) scale(1.1) } }
        @media (prefers-reduced-motion: no-preference) {
          .vz-drift-a { animation: vz-drift-a 26s ease-in-out infinite alternate }
          .vz-drift-b { animation: vz-drift-b 32s ease-in-out infinite alternate }
        }
      `}</style>

      {/* meniul: pastilă plutitoare, centrată, la 12 px de sus */}
      <header className="fixed inset-x-0 top-3 z-50 mx-auto w-[min(72rem,calc(100%-24px))] print:hidden">
        <div className={`flex items-center gap-6 rounded-full py-2 pl-5 pr-2 backdrop-blur-xl ${GLASS_DARK} bg-graphite/70`}>
          <Link href="/" aria-label="VISUALIZE, pagina de start" className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-arctic">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-color-white.svg" alt="VISUALIZE" className="h-6 w-auto" />
          </Link>
          <nav aria-label="Secțiuni" className="hidden flex-1 justify-center gap-1 text-sm text-polar/65 md:flex">
            {[
              ["#experiente", "Experiențe"],
              ["#cum", "Cum funcționează"],
              ["#confidentialitate", "Confidențialitate"],
              ["/camere", "Camere"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full px-3 py-1.5 transition-colors duration-150 hover:bg-white/[0.06] hover:text-polar">
                {label}
              </a>
            ))}
          </nav>
          <a href="#experiente" className={`ml-auto md:ml-0 ${BTN_PRIMARY_DARK} ${SIZE.sm}`}>
            Alege experiența
            <Arrow />
          </a>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {/* prima secțiune: cât ecranul, cu rețeaua fină și aura în Electric Blue */}
        <section aria-labelledby="titlu" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden pt-24">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10"
            style={{ maskImage: "linear-gradient(to bottom, black 55%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, black 55%, transparent)" }}
          >
            <div
              className="absolute inset-0"
              style={{
                backgroundImage:
                  "linear-gradient(rgba(245,245,247,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(245,245,247,0.04) 1px, transparent 1px)",
                backgroundSize: "56px 56px",
                maskImage: "radial-gradient(ellipse 70% 60% at 50% 35%, black 20%, transparent 75%)",
                WebkitMaskImage: "radial-gradient(ellipse 70% 60% at 50% 35%, black 20%, transparent 75%)",
              }}
            />
            <div className="vz-drift-a absolute left-1/2 top-[8%] size-[46rem] -translate-x-1/2 rounded-full bg-electric/20 blur-[150px]" />
            <div className="vz-drift-b absolute -left-40 bottom-0 size-[30rem] rounded-full bg-arctic/[0.08] blur-[140px]" />
          </div>

          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-5 text-center md:px-8">
            <div className={ENTER}>
              <LiveChip />
            </div>

            <div className="relative mt-6 px-3 py-3 md:px-10 md:py-5">
              {CORNERS.map((c, i) => (
                <span
                  key={i}
                  aria-hidden
                  className={`absolute size-5 border-arctic/70 transition-[opacity,scale] delay-500 duration-1000 ${EASE} motion-safe:starting:scale-125 motion-safe:starting:opacity-0 md:size-8 ${c}`}
                />
              ))}
              <h1 id="titlu" className="text-[1.875rem] font-extrabold leading-[1.05] tracking-[-0.02em] sm:text-5xl lg:text-7xl lg:leading-[1.02] xl:text-[5rem]">
                <span className="sr-only">Camerele văd tot. VISUALIZE se uită în locul oamenilor.</span>
                <RevealLine text="Camerele văd tot." startMs={80} />
                <RevealLine text="VISUALIZE se uită" startMs={520} className="text-arctic" />
                <RevealLine text="în locul oamenilor." startMs={960} className="text-arctic" />
              </h1>
            </div>

            <p className={`mt-5 max-w-[46rem] text-pretty text-[17px] leading-relaxed text-polar/65 delay-700 md:text-xl ${ENTER}`}>
              Transformăm imaginile camerelor în cifre: cât de lungă e coada, cât de aglomerat e, câți oameni se opresc la un
              stand. Fără recunoaștere facială, fără video salvat.
            </p>

            {/* cele 3 experiențe: butoanele mari ale paginii */}
            <div id="experiente" className="mt-9 w-full scroll-mt-24 md:mt-10">
              <h2 className="sr-only">Alege experiența</h2>
              <ul className="grid gap-4 text-left md:grid-cols-3 md:gap-5">
                {EXPERIENCES.map((e, i) => (
                  <li key={e.href} className={ENTER} style={{ transitionDelay: `${900 + i * 110}ms` }}>
                    <Spotlight
                      className={`h-full transition-[translate,box-shadow] duration-[250ms] ${EASE} hover:-translate-y-[3px] hover:shadow-[0_0_0_1px_rgba(14,132,242,0.35),0_24px_48px_-16px_rgba(0,0,0,0.8)] has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-arctic ${GLASS_DARK}`}
                    >
                      <Link href={e.href} className="relative flex h-full flex-col gap-5 p-6 focus-visible:outline-none md:p-7">
                        <div className="flex items-start justify-between">
                          <span className="grid size-12 place-items-center rounded-xl bg-electric/15 text-arctic ring-1 ring-inset ring-arctic/15">
                            <Icon>{e.icon}</Icon>
                          </span>
                          <span aria-hidden className="font-mono text-sm text-polar/30">
                            0{i + 1}
                          </span>
                        </div>
                        <div className="flex flex-1 flex-col gap-2">
                          <p className={`${EYEBROW} text-arctic`}>{e.eyebrow}</p>
                          <h3 className="text-2xl font-bold leading-tight tracking-[-0.02em] md:text-[1.75rem]">{e.title}</h3>
                          <p className="leading-relaxed text-polar/65">{e.text}</p>
                        </div>
                        <span className="inline-flex items-center gap-2 font-semibold text-polar">
                          Deschide
                          <svg
                            viewBox="0 0 24 24"
                            className={`size-[18px] transition-transform duration-300 ${EASE} group-hover/spot:translate-x-[3px]`}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden
                          >
                            <path d="M5 12h14M13 6l6 6-6 6" />
                          </svg>
                        </span>
                      </Link>
                    </Spotlight>
                  </li>
                ))}
              </ul>
            </div>

            <a
              href="#cum"
              aria-label="Coboară la „Cum funcționează”"
              className="my-8 grid size-10 place-items-center rounded-full text-polar/45 transition-colors hover:text-polar motion-safe:animate-bounce"
            >
              <Arrow down />
            </a>
          </div>
        </section>

        {/* Cum funcționează: 3 pași numerotați, legați printr-o linie */}
        <section id="cum" aria-labelledby="cum-titlu" className="scroll-mt-20 py-12 md:py-20">
          <div className="mx-auto w-full max-w-6xl px-5 md:px-8">
            <h2 id="cum-titlu" className="text-balance text-center text-3xl font-extrabold leading-tight tracking-[-0.02em] md:text-5xl md:leading-none">
              Trei pași, <span className="text-arctic">de la cameră la cifre.</span>
            </h2>
            <ol className="relative mt-10 grid gap-8 md:mt-14 md:grid-cols-3 md:gap-6">
              {/* linia care leagă cercurile (pe laptop orizontală, pe telefon verticală) */}
              <span aria-hidden className="absolute bottom-6 left-5 top-6 w-px bg-white/10 md:bottom-auto md:left-[16.66%] md:right-[16.66%] md:top-5 md:h-px md:w-auto" />
              {STEPS.map((s, i) => (
                <li key={s.title} className="relative flex gap-5 md:flex-col md:items-center md:text-center">
                  <span className="relative z-10 grid size-10 shrink-0 place-items-center rounded-full bg-electric text-[15px] font-semibold text-white shadow-[0_0_0_4px_rgba(14,132,242,0.18),0_4px_14px_rgba(14,132,242,0.35)]">
                    0{i + 1}
                  </span>
                  <div className={`flex-1 p-5 md:w-full md:p-6 ${CARD_DARK}`}>
                    <span className="mb-3 inline-grid size-10 place-items-center rounded-xl bg-white/[0.06] text-arctic md:mx-auto md:mb-4">
                      <Icon className="size-5">{s.icon}</Icon>
                    </span>
                    <h3 className="text-xl font-bold tracking-[-0.02em] md:text-2xl">{s.title}</h3>
                    <p className="mt-2 leading-relaxed text-polar/65">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Fără fețe, doar cifre: cardul evidențiat al paginii (aura în accent) */}
        <section id="confidentialitate" aria-labelledby="conf-titlu" className="scroll-mt-20 py-12 md:py-16">
          <div className="mx-auto w-full max-w-3xl px-5 md:px-8">
            <div className={`p-8 text-center shadow-[0_0_32px_rgba(14,132,242,0.14)] md:p-10 ${CARD_DARK}`}>
              <h2 id="conf-titlu" className="text-balance text-3xl font-extrabold tracking-[-0.02em] md:text-4xl">
                Fără fețe, <span className="text-arctic">doar cifre.</span>
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-pretty leading-relaxed text-polar/65 md:text-lg">
                Nu recunoaștem pe nimeni și nu salvăm imagini. Fanii și sponsorii văd doar cifre. Imaginile rămân la echipa de
                siguranță, cu blur la un click.
              </p>
              <ul className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row sm:flex-wrap">
                {PRIVACY.map((p) => (
                  <li key={p} className="inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3.5 py-2 text-[13px] font-medium text-polar/85 ring-1 ring-inset ring-white/[0.08]">
                    <svg viewBox="0 0 16 16" className="size-3.5 text-good" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M3 8.5l3 3 7-7" />
                    </svg>
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* chemarea finală */}
        <section aria-labelledby="final-titlu" className="py-16 text-center md:py-24">
          <div className="mx-auto w-full max-w-4xl px-5 md:px-8">
            <h2 id="final-titlu" className="text-4xl font-extrabold leading-[1.05] tracking-[-0.02em] md:text-7xl">
              Festivalul tău, <span className="block text-arctic">în cifre, live.</span>
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-pretty text-polar/65 md:text-lg">
              Alege din ce rol vezi demo-ul. Toate ecranele primesc aceleași date, în același timp.
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <a href="#experiente" className={`${BTN_PRIMARY_DARK} ${SIZE.lg}`}>
                Alege experiența
                <Arrow />
              </a>
              <Link href="/camere" className={`${BTN_SECONDARY_DARK} ${SIZE.lg}`}>
                Vezi ce văd camerele
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06]">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-5 py-8 text-sm text-polar/50 md:flex-row md:justify-between md:px-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-color-white.svg" alt="VISUALIZE" className="h-5 w-auto opacity-80" />
          <p className="text-center">Demo pe clipuri înregistrate, rulate la viteză reală și procesate live, ca niște camere.</p>
          <p>Echipa VISUALIZE · HACKSTAGE 2026</p>
        </div>
      </footer>
    </div>
  );
}

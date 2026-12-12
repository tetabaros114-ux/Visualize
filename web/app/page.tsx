import Link from "next/link";
import { Fragment } from "react";
import { ArrowRight, EyeOff, LayoutDashboard, ShieldCheck, Smartphone, Store, VideoOff } from "@/components/icons";
import { Features } from "@/components/StartLive";
import StartScreen from "@/components/StartScreen";
import MetalSmiley from "@/components/MetalSmiley";
import { ARROW, CARD_L, CONTAINER } from "@/components/styles";
import "./start.css";

/* Pagina de start, în stilul designului v3 al lui Flo (ca platforma): luminoasă, Electric Blue ca singur
   accent. Antetul e transparent, peste petele albastre în mișcare (doar aici, nu și în platformă), cu
   paginile pe mijloc. Două fețe metalice mari din brand ies de după marginile ecranului, în stânga și în
   dreapta. Sloganul (pe un singur rând) și butoanele stau împreună fix în centrul ecranului; dedesubt se vede începutul ecranului cu platforma, live, aplecat spre
   tine, care se îndreaptă la scroll. Apoi cele trei experiențe (Festival, Fan, Sponsor), cu cine plătește și ce
   câștigă fiecare; jos, cele 4 funcționalități, cu cifrele de acum. Fără etichete mici
   deasupra titlurilor și fără punct după titluri. Animațiile și distanțele: app/start.css. */

const LINKS = [
  { href: "/ops", label: "Festival" },
  { href: "/sponsor", label: "Standuri" },
  { href: "/fan", label: "Aplicația fanilor" },
  { href: "/cazuri", label: "Cazuri" },
  { href: "/ajutor", label: "Ajutor" },
];

const PRIVACY = [
  { Icon: EyeOff, text: "Fără recunoaștere facială" },
  { Icon: VideoOff, text: "Fără video salvat" },
  { Icon: ShieldCheck, text: "Doar cifre pe ecranele publice" },
];

/* Cele trei experiențe: cine le folosește, ce vede, cine plătește și ce câștigă (textele echipei). */
const EXPERIENCES = [
  {
    Icon: LayoutDashboard,
    role: "Festival",
    text: "Alertele, mulțimea, cozile și camerele, pe un singur ecran.",
    href: "/ops",
    cta: "Deschide platforma",
    pays: "Organizatorul plătește licența",
    gains: "reacționează mai repede și vinde mai mult",
  },
  {
    Icon: Smartphone,
    role: "Fan",
    text: "Cât se așteaptă la cozi și cât de aglomerat e, în aplicația festivalului.",
    href: "/fan",
    cta: "Vezi aplicația",
    pays: "Gratuit pentru fani",
    gains: "mai puțin timp la coadă",
  },
  {
    Icon: Store,
    role: "Sponsor",
    text: "Câți trec pe lângă stand, câți se opresc, câți intră și cât stau.",
    href: "/sponsor",
    cta: "Vezi raportul",
    pays: "Inclus în pachetul de sponsorizare",
    gains: "cifre reale pentru stand",
  },
];

/* Sloganul, pe un singur rând; fiecare cuvânt apare pe rând (st-word). */
const TITLE = ["Vedem", "ce", "nu", "se", "vede"];

/* Petele albastre: culoarea, mărimea, locul, opacitatea și drumul fiecăreia (procentele sunt din
   înălțimea zonei de sus: titlul pe un ecran întreg + ecranul platformei). */
const BLOBS = [
  { "--c": "var(--electric)", "--o": 0.62, "--a": "st-drift-a 19s", width: 660, height: 660, left: "-8%", top: "-6%" },
  { "--c": "var(--arctic)", "--o": 1, "--a": "st-drift-b 23s", width: 740, height: 740, right: "-10%", top: "-4%" },
  { "--c": "var(--electric)", "--o": 0.36, "--a": "st-drift-c 17s reverse", width: 860, height: 500, left: "26%", top: "12%" },
  { "--c": "var(--glacier)", "--o": 1, "--a": "st-drift-c 27s", width: 1080, height: 720, left: "16%", top: "40%" },
  { "--c": "var(--electric)", "--o": 0.52, "--a": "st-drift-a 21s reverse", width: 660, height: 660, right: "0%", top: "50%" },
  { "--c": "var(--arctic)", "--o": 1, "--a": "st-drift-b 25s reverse", width: 620, height: 620, left: "-2%", top: "58%" },
] as unknown as React.CSSProperties[];

export default function StartPage() {
  return (
    <main className="flex-1 bg-polar text-graphite">
      <div className="st-hero">
        <div aria-hidden className="st-blobs">
          {BLOBS.map((b, i) => (
            <span key={i} className="st-blob" style={b} />
          ))}
        </div>

        {/* fețele metalice mari din brand, care ies de după marginile ecranului, în stânga și în dreapta;
            secțiunea cu titlul lasă mouse-ul să treacă spre ele (clipesc la hover) */}
        <div aria-hidden className="st-peek l">
          <div className="st-bob">
            <MetalSmiley id="l" />
          </div>
        </div>
        <div aria-hidden className="st-peek r">
          <div className="st-bob">
            <MetalSmiley id="r" />
          </div>
        </div>

        <header className="absolute inset-x-0 top-0 z-10">
          <div className={`${CONTAINER} grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-6`}>
            <Link
              href="/"
              aria-label="VISUALIZE, pagina de start"
              className="justify-self-start rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-electric"
            >
              {/* logo-ul original al lui Flo (orizontal, color + negru), ca în meniul platformei */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo-color-black.svg" alt="VISUALIZE" className="h-7 w-auto" />
            </Link>
            <nav aria-label="Paginile platformei" className="hidden items-center gap-1 lg:flex">
              {LINKS.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="inline-flex h-8 items-center rounded-lg px-4 text-14 font-medium text-o-text-2 transition-colors hover:bg-white/70 hover:text-graphite focus-visible:outline-2 focus-visible:outline-electric"
                >
                  {l.label}
                </Link>
              ))}
            </nav>
            <Link href="/ops" className="st-btn st-btn-p sm col-start-3 justify-self-end">
              Deschide platforma
            </Link>
          </div>
        </header>

        {/* Titlul și butoanele, împreună, stau exact în centrul ecranului. */}
        <section aria-labelledby="titlu" className={`${CONTAINER} pointer-events-none relative z-[1] flex min-h-[100svh] flex-col items-center justify-center text-center *:pointer-events-auto`}>
          <h1 id="titlu" className="st-h1 font-semibold text-graphite">
            {TITLE.map((w, i) => (
              <Fragment key={w}>
                {i > 0 && " "}
                <span className="st-word" style={{ "--i": i } as React.CSSProperties}>
                  {w}
                </span>
              </Fragment>
            ))}
          </h1>
          <div className="st-in mt-8 flex w-full flex-col justify-center gap-4 sm:w-auto sm:flex-row" style={{ "--d": "420ms" } as React.CSSProperties}>
            <Link href="/ops" className="st-btn st-btn-p shine">
              Deschide platforma <ArrowRight size={16} strokeWidth={2} className="st-arrow" />
            </Link>
            <Link href="/ajutor" className="st-btn st-btn-s">
              Cum funcționează
            </Link>
          </div>
        </section>

        {/* ecranul cu platforma: începutul lui se vede jos, pe primul ecran */}
        <div className={`${CONTAINER} -mt-32 pb-16`}>
          <StartScreen />
        </div>
      </div>

      {/* cine folosește VISUALIZE, cine plătește și ce câștigă fiecare */}
      <section aria-labelledby="experiente" className={`${CONTAINER} flex flex-col gap-6 pb-16`}>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h2 id="experiente" className="max-w-[640px] text-balance text-24 font-semibold tracking-[-0.02em] sm:text-32">
            Cine plătește și ce câștigă
          </h2>
          <Link
            href="/cazuri"
            className="group inline-flex items-center gap-2 rounded-md text-14 font-semibold text-electric focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-electric"
          >
            Vezi cazurile de utilizare <ArrowRight size={16} className={ARROW} />
          </Link>
        </div>
        <ul className="grid gap-4 md:grid-cols-3">
          {EXPERIENCES.map(({ Icon, role, text, href, cta, pays, gains }) => (
            <li key={role} className="flex">
              <Link
                href={href}
                className={`group ${CARD_L} flex w-full flex-col p-6 transition-[border-color,box-shadow,transform] duration-300 ease-out hover:-translate-y-1 hover:border-o-line-2 hover:shadow-[0_24px_48px_-24px_rgba(29,29,31,0.25)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-electric`}
              >
                <div className="flex h-8 items-center gap-2">
                  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border border-o-line bg-polar text-graphite">
                    <Icon size={16} strokeWidth={1.75} />
                  </span>
                  <h3 className="text-14 font-semibold">{role}</h3>
                </div>
                <p className="mt-4 flex-1 text-14 text-o-text-2">{text}</p>
                <p className="mt-6 flex min-h-16 items-center rounded-xl bg-o-tint px-4 py-3 text-[13px] leading-[1.5] text-o-text-2">
                  <span>
                    <b className="font-semibold text-graphite">{pays}</b>
                    <span aria-hidden className="mx-2 text-o-text-3">
                      ·
                    </span>
                    {gains}
                  </span>
                </p>
                <span className="mt-6 inline-flex items-center gap-2 text-[13px] font-semibold text-electric">
                  {cta} <ArrowRight size={16} className={ARROW} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className={`${CONTAINER} flex flex-col gap-8 pb-16`}>
        <section aria-labelledby="functii" className="flex flex-col gap-6">
          <h2 id="functii" className="max-w-[640px] text-balance text-24 font-semibold tracking-[-0.02em] sm:text-32">
            Ce vede VISUALIZE, acum
          </h2>
          <Features />
        </section>
        <ul aria-label="Confidențialitate" className="flex flex-wrap gap-x-8 gap-y-4">
          {PRIVACY.map(({ Icon, text }) => (
            <li key={text} className="inline-flex items-center gap-2 text-14 text-o-text-2">
              <Icon size={16} strokeWidth={1.75} className="text-graphite" /> {text}
            </li>
          ))}
        </ul>
      </div>

      <footer className="border-t border-o-line bg-white">
        <div className={`${CONTAINER} flex flex-col gap-2 py-8 text-[13px] text-o-text-2 sm:flex-row sm:items-center sm:justify-between`}>
          <p>Demo pe clipuri înregistrate, procesate în timp real, la viteză reală.</p>
          <p>Echipa VISUALIZE · HACKSTAGE 2026</p>
        </div>
      </footer>
    </main>
  );
}

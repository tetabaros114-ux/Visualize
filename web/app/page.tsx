import Link from "next/link";
import { ArrowDown, Cctv, EyeOff, ScanEye, ShieldCheck, Activity, VideoOff } from "@/components/icons";
import { ExperienceCards, LiveBand } from "@/components/StartLive";
import { BrandPattern } from "@/components/ui";
import { BTN_PRIMARY, BTN_SECONDARY_D, BTN_SIZE, CARD_D, CONTAINER, LABEL } from "@/components/styles";

/* Pagina de start (redesign 12 dec): graphite, un singur element principal (fraza), banda cu 3 cifre
   live din engine, apoi cele 3 experiențe cu miniaturile lor. Identitatea lui Flo: logo-ul original
   (color + alb pe graphite), pattern-ul din Brand Sheets doar ca textură, în dreapta hero-ului, fără text
   deasupra lui. Doar două greutăți: 400 și 600. */

const STEPS = [
  { Icon: Cctv, title: "Camerele pe care le aveți deja", text: "Fluxurile video ajung la VISUALIZE; nu se salvează nimic." },
  { Icon: ScanEye, title: "Modelul vede oameni, nu fețe", text: "YOLO recunoaște persoanele din cadru; regulile pe zone le transformă în cifre." },
  { Icon: Activity, title: "Cifre și alerte, live", text: "Cozi, aglomerație și trafic la standuri, în aplicația fanului și pe ecranele echipei." },
];

const PRIVACY = [
  { Icon: EyeOff, text: "Fără recunoaștere facială" },
  { Icon: VideoOff, text: "Fără video salvat" },
  { Icon: ShieldCheck, text: "Doar cifre pe ecranele publice" },
];

export default function StartPage() {
  return (
    <main className="flex-1 bg-graphite text-polar">
      <section className="relative overflow-hidden">
        {/* textura: doar în dreapta, sub antet, estompată spre text */}
        <BrandPattern
          size={760}
          className="bottom-0 right-0 top-24 hidden w-[46%] lg:block"
          style={{
            maskImage: "linear-gradient(to right, transparent 0%, transparent 38%, black 78%), linear-gradient(to bottom, black 70%, transparent)",
            maskComposite: "intersect",
            WebkitMaskComposite: "source-in",
          }}
        />
        <div className={`${CONTAINER} relative`}>
          <header className="flex h-24 items-center justify-between gap-6">
            {/* spațiul liber din jurul logo-ului ≥ înălțimea iconiței (32 px) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-color-white.svg" alt="VISUALIZE" className="h-7 w-auto md:h-8" />
            <Link href="/camere" className="text-14 font-semibold text-fg-2 transition-colors hover:text-polar">
              Camere
            </Link>
          </header>

          <div className="max-w-[840px] pb-16 pt-12 md:pb-24 md:pt-16">
            <p className={`${LABEL} text-fg-2`}>Analiză video pentru festivaluri</p>
            <h1 className="mt-6 text-balance text-32 font-semibold tracking-[-0.02em] sm:text-48 lg:text-72">
              Camerele văd tot. <span className="block text-arctic">VISUALIZE se uită în locul oamenilor.</span>
            </h1>
            <p className="mt-6 max-w-[640px] text-pretty text-16 text-fg-2 sm:text-20">
              Din fluxurile camerelor, în timp real: cât se așteaptă la cozi, cât de aglomerat e la scenă și câți se opresc la
              standuri. Fără fețe și fără video salvat, doar cifre.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <a href="#experiente" className={`${BTN_PRIMARY} ${BTN_SIZE.lg} w-full sm:w-auto`}>
                Alege experiența <ArrowDown size={20} />
              </a>
              <Link href="/camere" className={`${BTN_SECONDARY_D} ${BTN_SIZE.lg} w-full sm:w-auto`}>
                <Cctv size={20} /> Vezi ce văd camerele
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className={`${CONTAINER} flex flex-col gap-24 pb-24`}>
        <LiveBand />

        <section id="experiente" aria-labelledby="experiente-titlu" className="scroll-mt-8">
          <div className="max-w-[640px]">
            <p className={`${LABEL} text-fg-2`}>Trei experiențe</p>
            <h2 id="experiente-titlu" className="mt-4 text-balance text-32 font-semibold tracking-[-0.02em]">
              Aceleași camere, trei feluri de a le folosi.
            </h2>
          </div>
          <div className="mt-8">
            <ExperienceCards />
          </div>
        </section>

        <section aria-labelledby="cum" className="grid gap-8 lg:grid-cols-[1fr_2fr]">
          <div>
            <p className={`${LABEL} text-fg-2`}>Cum funcționează</p>
            <h2 id="cum" className="mt-4 text-balance text-32 font-semibold tracking-[-0.02em]">
              De la cameră la cifre, în timp real.
            </h2>
          </div>
          <div className="flex flex-col gap-6">
            <ol className="grid gap-6 md:grid-cols-3">
              {STEPS.map(({ Icon, title, text }) => (
                <li key={title} className={`${CARD_D} p-6`}>
                  <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-arctic">
                    <Icon size={20} />
                  </span>
                  <h3 className="mt-6 text-balance text-16 font-semibold">{title}</h3>
                  <p className="mt-2 text-14 text-fg-2">{text}</p>
                </li>
              ))}
            </ol>
            <ul aria-label="Confidențialitate" className="flex flex-wrap gap-x-8 gap-y-3">
              {PRIVACY.map(({ Icon, text }) => (
                <li key={text} className="inline-flex items-center gap-2 text-14 text-fg-2">
                  <Icon size={16} className="text-polar" /> {text}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <footer className="border-t border-hair-d">
        <div className={`${CONTAINER} flex flex-col gap-2 py-8 text-14 text-fg-2 sm:flex-row sm:items-center sm:justify-between`}>
          <p>Demo pe clipuri înregistrate, procesate în timp real, la viteză reală.</p>
          <p>Echipa VISUALIZE · HACKSTAGE 2026</p>
        </div>
      </footer>
    </main>
  );
}

import Link from "next/link";
import { Activity, ArrowRight, Cctv, EyeOff, ScanEye, ShieldCheck, VideoOff } from "@/components/icons";
import { EngineLive, ExperienceCards, LiveBand } from "@/components/StartLive";
import { BTN_PRIMARY, BTN_SECONDARY_L, BTN_SIZE, CARD_L, CONTAINER, LABEL } from "@/components/styles";

/* Pagina de start, în stilul designului v3 al lui Flo (ca platforma): luminoasă, Electric Blue ca singur
   accent, carduri albe cu bordura #EAEAEE. Antetul duce direct la paginile platformei, cu aceleași nume
   ca în meniul ei; apoi fraza principală, cele 3 cifre live, cele 3 publicuri și cum funcționează. */

const LINKS = [
  { href: "/ops", label: "Festival" },
  { href: "/sponsor", label: "Standuri" },
  { href: "/fan", label: "Aplicația fanilor" },
  { href: "/ajutor", label: "Ajutor" },
];

const STEPS = [
  { Icon: Cctv, title: "Camerele pe care le aveți deja", text: "Fluxurile video ajung la VISUALIZE; nu se salvează nimic." },
  { Icon: ScanEye, title: "Modelul vede oameni, nu fețe", text: "YOLO găsește persoanele din cadru; regulile pe zone le transformă în cifre." },
  { Icon: Activity, title: "Cifre și alerte, live", text: "Cozi, aglomerație și trafic la standuri, în aplicația fanului și pe ecranele echipei." },
];

const PRIVACY = [
  { Icon: EyeOff, text: "Fără recunoaștere facială" },
  { Icon: VideoOff, text: "Fără video salvat" },
  { Icon: ShieldCheck, text: "Doar cifre pe ecranele publice" },
];

const Circle = ({ children }: { children: React.ReactNode }) => (
  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border border-o-line bg-polar text-graphite">
    {children}
  </span>
);

export default function StartPage() {
  return (
    <main className="flex-1 bg-polar text-graphite">
      <header className="border-b border-o-line bg-white">
        <div className={`${CONTAINER} flex h-16 items-center gap-6`}>
          <Link href="/" aria-label="VISUALIZE, pagina de start" className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-electric">
            {/* logo-ul original al lui Flo (orizontal, color + negru), ca în meniul platformei */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-color-black.svg" alt="VISUALIZE" className="h-7 w-auto" />
          </Link>
          <nav aria-label="Paginile platformei" className="hidden items-center gap-1 md:flex">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="inline-flex h-8 items-center rounded-lg px-3 text-14 font-medium text-o-text-2 transition-colors hover:bg-polar hover:text-graphite focus-visible:outline-2 focus-visible:outline-electric"
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <span className="hidden sm:inline-flex">
              <EngineLive />
            </span>
            <Link href="/ops" className={`${BTN_PRIMARY} ${BTN_SIZE.md}`}>
              Deschide platforma
            </Link>
          </div>
        </div>
      </header>

      <div className={`${CONTAINER} flex flex-col gap-12 pb-16 pt-12 md:gap-16 md:pt-16`}>
        <section aria-labelledby="titlu" className="max-w-[880px]">
          <p className={`${LABEL} text-o-text-3`}>Analiză video pentru festivaluri</p>
          <h1 id="titlu" className="mt-4 text-balance text-32 font-semibold tracking-[-0.03em] sm:text-48 lg:text-64 lg:leading-[1.05]">
            Camerele văd tot. <span className="text-o-text-3">VISUALIZE se uită în locul oamenilor.</span>
          </h1>
          <p className="mt-6 max-w-[640px] text-pretty text-16 text-o-text-2 sm:text-[18px] sm:leading-[1.55]">
            Din fluxurile camerelor, în timp real: cât se așteaptă la cozi, cât de aglomerat e la scenă și câți se opresc la standuri. Fără
            fețe și fără video salvat, doar cifre.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            <Link href="/ops" className={`${BTN_PRIMARY} ${BTN_SIZE.lg} w-full sm:w-auto`}>
              Deschide platforma <ArrowRight size={16} strokeWidth={1.75} />
            </Link>
            <Link href="/ajutor" className={`${BTN_SECONDARY_L} ${BTN_SIZE.lg} w-full sm:w-auto`}>
              Cum funcționează
            </Link>
          </div>
        </section>

        <LiveBand />

        <section id="experiente" aria-labelledby="experiente-titlu" className="flex scroll-mt-8 flex-col gap-6">
          <div className="max-w-[640px]">
            <p className={`${LABEL} text-o-text-3`}>Trei publicuri</p>
            <h2 id="experiente-titlu" className="mt-2 text-balance text-24 font-semibold tracking-[-0.02em] sm:text-32">
              Aceleași camere, trei feluri de a le folosi.
            </h2>
          </div>
          <ExperienceCards />
        </section>

        <section aria-labelledby="cum" className="grid gap-6 lg:grid-cols-[1fr_2fr]">
          <div>
            <p className={`${LABEL} text-o-text-3`}>Cum funcționează</p>
            <h2 id="cum" className="mt-2 text-balance text-24 font-semibold tracking-[-0.02em] sm:text-32">
              De la cameră la cifre, în timp real.
            </h2>
            <Link href="/ajutor" className="mt-4 inline-flex items-center gap-2 text-[13px] font-semibold text-electric hover:underline hover:underline-offset-4">
              Ghidul complet: cum citești cifrele <ArrowRight size={16} strokeWidth={1.75} />
            </Link>
          </div>
          <div className="flex flex-col gap-6">
            <ol className="grid gap-4 md:grid-cols-3">
              {STEPS.map(({ Icon, title, text }, i) => (
                <li key={title} className={`${CARD_L} flex flex-col gap-4 p-6`}>
                  <div className="flex h-8 items-center gap-2">
                    <Circle>
                      <Icon size={15} strokeWidth={2} />
                    </Circle>
                    <span className="text-12 font-medium text-o-text-3">Pasul {i + 1}</span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <h3 className="text-balance text-14 font-semibold">{title}</h3>
                    <p className="text-[13px] text-o-text-2">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <ul aria-label="Confidențialitate" className="flex flex-wrap gap-x-8 gap-y-3">
              {PRIVACY.map(({ Icon, text }) => (
                <li key={text} className="inline-flex items-center gap-2 text-14 text-o-text-2">
                  <Icon size={16} strokeWidth={1.75} className="text-graphite" /> {text}
                </li>
              ))}
            </ul>
          </div>
        </section>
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

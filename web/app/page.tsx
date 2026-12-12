import Link from "next/link";
import { Activity, ArrowRight, Cctv, EyeOff, ScanEye, ShieldCheck, VideoOff } from "@/components/icons";
import { EngineLive, ExperienceCards } from "@/components/StartLive";
import StartScreen from "@/components/StartScreen";
import { CARD_L, CONTAINER } from "@/components/styles";
import "./start.css";

/* Pagina de start, în stilul designului v3 al lui Flo (ca platforma): luminoasă, Electric Blue ca singur
   accent. Sub antet: sloganul centrat, două butoane și ecranul platformei, live, peste pete albastre în
   mișcare (doar aici, nu și în platformă); apoi cele 3 publicuri și cum funcționează. Fără etichete mici
   deasupra titlurilor. Animațiile și distanțele: app/start.css. */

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

/* Sloganul, pe două rânduri; fiecare cuvânt apare pe rând (st-word). */
const TITLE = [
  ["Vedem", "ce"],
  ["nu", "se", "vede."],
];

/* Petele albastre de sub antet: culoarea, mărimea, locul, opacitatea și drumul fiecăreia. */
const BLOBS = [
  { "--c": "var(--electric)", "--o": 0.42, "--a": "st-drift-a 19s", width: 560, height: 560, left: "-8%", top: "-14%" },
  { "--c": "var(--arctic)", "--o": 0.9, "--a": "st-drift-b 23s", width: 640, height: 640, right: "-10%", top: "-6%" },
  { "--c": "var(--electric)", "--o": 0.22, "--a": "st-drift-c 17s reverse", width: 720, height: 420, left: "28%", top: "4%" },
  { "--c": "var(--glacier)", "--o": 1, "--a": "st-drift-c 27s", width: 960, height: 640, left: "18%", top: "34%" },
  { "--c": "var(--electric)", "--o": 0.34, "--a": "st-drift-a 21s reverse", width: 560, height: 560, right: "2%", top: "50%" },
  { "--c": "var(--arctic)", "--o": 0.75, "--a": "st-drift-b 25s reverse", width: 520, height: 520, left: "0%", top: "58%" },
] as unknown as React.CSSProperties[];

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
            <Link href="/ops" className="st-btn st-btn-p sm">
              Deschide platforma
            </Link>
          </div>
        </div>
      </header>

      <section aria-labelledby="titlu" className="st-hero">
        <div aria-hidden className="st-blobs">
          {BLOBS.map((b, i) => (
            <span key={i} className="st-blob" style={b} />
          ))}
        </div>
        <div className={`${CONTAINER} flex flex-col items-center pb-16 pt-12 text-center md:pt-16`}>
          <h1 id="titlu" className="text-48 font-semibold tracking-[-0.045em] text-graphite sm:text-72 lg:text-[96px] lg:leading-[96px]">
            {TITLE.map((line, l) => (
              <span key={l} className="block">
                {line.map((w, i) => (
                  <span key={w} className="st-word" style={{ "--i": l * 2 + i } as React.CSSProperties}>
                    {w}
                    {i < line.length - 1 && "\u00a0"}
                  </span>
                ))}
              </span>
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
          <div className="mt-12 w-full">
            <StartScreen />
          </div>
        </div>
      </section>

      <div className={`${CONTAINER} flex flex-col gap-12 pb-16 md:gap-16`}>
        <section id="experiente" aria-labelledby="experiente-titlu" className="flex scroll-mt-8 flex-col gap-6">
          <div className="max-w-[640px]">
            <h2 id="experiente-titlu" className="text-balance text-24 font-semibold tracking-[-0.02em] sm:text-32">
              Aceleași camere, trei feluri de a le folosi.
            </h2>
          </div>
          <ExperienceCards />
        </section>

        <section aria-labelledby="cum" className="grid gap-6 lg:grid-cols-[1fr_2fr]">
          <div>
            <h2 id="cum" className="text-balance text-24 font-semibold tracking-[-0.02em] sm:text-32">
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

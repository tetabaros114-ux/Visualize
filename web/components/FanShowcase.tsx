"use client";

import { useEffect, useRef, useState } from "react";
import { WIDGET_MSG, type WidgetMessage } from "@/components/FanEmbed";
import { Bell, Calendar, ChevronLeft, Clock, EyeOff, House, Map as MapIcon, MapPin, Ticket, Users } from "@/components/icons";
import PhoneFrame from "@/components/PhoneFrame";
import { CARD_L, LABEL } from "@/components/styles";
import { BrandPattern } from "@/components/ui";
import { anim } from "@/lib/org";

/* Experiența fanului (/fan): widget-ul VISUALIZE în aplicația unui festival INVENTAT („Echovale”, fără
   numele sau logo-ul unui festival real), într-un telefon desenat în CSS, mare și centrat. Aplicația
   folosește identitatea VISUALIZE (paleta, Outfit, pattern-ul din Brand Sheets ca textură, doar în
   colțul header-ului fără text). Cardul (iframe /embed/fan?view=card) deschide ecranul întreg
   (iframe /embed/fan?view=full), cu bara de sus a aplicației gazdă („‹”). */

const ACCENT = "0e84f2";

/** Semnul festivalului inventat: un punct și unde, ca un ecou. */
function EchovaleMark() {
  return (
    <svg viewBox="0 0 28 28" className="size-6 text-arctic" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M6 20a8 8 0 0 1 0-12" opacity="0.5" />
      <path d="M11 17a4 4 0 0 1 0-6" opacity="0.8" />
      <circle cx="16" cy="14" r="2.2" fill="currentColor" stroke="none" />
      <path d="M21 11a4 4 0 0 1 0 6" opacity="0.8" />
      <path d="M26 8a8 8 0 0 1 0 12" opacity="0.5" />
    </svg>
  );
}

/** Imaginea abstractă din header: lumina scenei (Electric Blue, Arctic Blue) pe graphite. */
function StageArt() {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 390 320" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <radialGradient id="echo-glow-a" cx="82%" cy="20%" r="62%">
          <stop offset="0" stopColor="#0E84F2" stopOpacity="0.5" />
          <stop offset="1" stopColor="#0E84F2" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="echo-glow-b" cx="100%" cy="90%" r="50%">
          <stop offset="0" stopColor="#99E7FD" stopOpacity="0.22" />
          <stop offset="1" stopColor="#99E7FD" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="echo-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.5" stopColor="#1D1D1F" stopOpacity="0" />
          <stop offset="1" stopColor="#1D1D1F" />
        </linearGradient>
      </defs>
      <rect width="390" height="320" fill="#1D1D1F" />
      <rect width="390" height="320" fill="url(#echo-glow-a)" />
      <rect width="390" height="320" fill="url(#echo-glow-b)" />
      <path d="M322 64 L96 320 L150 320 Z" fill="#99E7FD" fillOpacity="0.05" />
      <path d="M322 64 L236 320 L280 320 Z" fill="#0E84F2" fillOpacity="0.12" />
      {[36, 72, 108, 144, 180, 216].map((r, i) => (
        <circle key={r} cx="322" cy="64" r={r} fill="none" stroke="#99E7FD" strokeOpacity={0.2 - i * 0.03} strokeWidth="1" />
      ))}
      <rect width="390" height="320" fill="url(#echo-fade)" />
    </svg>
  );
}

const TABS = [
  { label: "Acasă", Icon: House },
  { label: "Program", Icon: Calendar },
  { label: "Hartă", Icon: MapIcon },
  { label: "Bilet", Icon: Ticket },
];

/** Aplicația festivalului inventat, pe ecranul telefonului (390 × 844). */
function FestivalApp() {
  const [open, setOpen] = useState(false);
  const [cardH, setCardH] = useState(320);
  const card = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const m = e.data as WidgetMessage | undefined;
      if (m?.source !== WIDGET_MSG || e.source !== card.current?.contentWindow) return;
      if (m.type === "height" && m.height > 40) setCardH(m.height);
      if (m.type === "open") setOpen(true);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  return (
    <div className="absolute inset-0 bg-graphite font-sans text-polar">
      {/* ecranul principal al aplicației */}
      <div inert={open} className="absolute inset-0 overflow-y-auto pb-[100px] [scrollbar-width:none]">
        <header className="relative h-[320px] overflow-hidden">
          <StageArt />
          {/* textura VISUALIZE: doar în colțul din dreapta-sus, unde nu e text */}
          <BrandPattern
            size={420}
            opacity={0.08}
            className="right-0 top-[48px] h-[196px] w-[56%]"
            style={{ maskImage: "linear-gradient(to right, transparent, black 45%), linear-gradient(to bottom, black 60%, transparent)", maskComposite: "intersect" }}
          />
          <div className="absolute inset-x-0 top-[62px] flex items-center justify-between px-5">
            <span className="flex items-center gap-2">
              <EchovaleMark />
              <span className="text-14 font-semibold tracking-[0.16em]">ECHOVALE</span>
            </span>
            <span className="grid size-10 place-items-center rounded-full border border-hair-d bg-surface-2" aria-hidden>
              <Bell size={20} />
            </span>
          </div>
          <div className="absolute inset-x-0 bottom-6 px-5">
            <p className={`${LABEL} text-fg-2`}>Sâmbătă · Ziua 2 din 3</p>
            <p className="mt-2 text-32 font-semibold tracking-[-0.02em]">Bună seara!</p>
            <p className="mt-1 flex items-center gap-1 text-14 text-fg-2">
              <MapPin size={16} /> Ești în festival · porțile se închid la 02:00
            </p>
          </div>
        </header>

        <div className="flex flex-col gap-4 px-4">
          {/* widget-ul VISUALIZE: cardul (4.1) */}
          <iframe
            ref={card}
            src={`/embed/fan?view=card&accent=${ACCENT}`}
            title="Widget VISUALIZE: acum la festival"
            className="block w-full border-0 transition-[height] duration-300 ease-out"
            style={{ height: cardH, colorScheme: "normal" }}
          />

          <div className="rounded-2xl border border-hair-d bg-surface p-4">
            <p className={`${LABEL} text-fg-2`}>Urmează pe Scena mare</p>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-20 font-semibold">Concertul de închidere</p>
                <p className="text-14 text-fg-2">Ușile spre față se deschid la 22:00</p>
              </div>
              <p className="text-24 font-semibold tabular-nums">22:30</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {[
              { t: "Harta festivalului", Icon: MapIcon },
              { t: "Programul meu", Icon: Calendar },
            ].map(({ t, Icon }) => (
              <div key={t} className="rounded-2xl border border-hair-d bg-surface p-4">
                <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-arctic">
                  <Icon size={20} />
                </span>
                <p className="mt-4 text-16 font-semibold">{t}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ecranul întreg al widget-ului (4.2), deschis de aplicație ca un ecran nou */}
      <div
        inert={!open}
        aria-hidden={!open}
        className={`absolute inset-0 z-20 flex flex-col bg-graphite pb-[84px] pt-[54px] transition-transform duration-300 ease-out motion-reduce:transition-none ${open ? "translate-x-0" : "translate-x-full"}`}
      >
        <div className="flex h-12 shrink-0 items-center gap-1 px-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Înapoi în aplicația festivalului"
            className="grid size-10 place-items-center rounded-full text-arctic transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-arctic"
          >
            <ChevronLeft size={24} strokeWidth={2} />
          </button>
          <p className="text-16 font-semibold">Cozi și aglomerație</p>
        </div>
        <iframe
          src={`/embed/fan?view=full&accent=${ACCENT}`}
          title="Widget VISUALIZE: cozi și aglomerație"
          className="block w-full flex-1 border-0"
          style={{ colorScheme: "normal" }}
        />
      </div>

      {/* meniul de jos al aplicației */}
      <nav aria-hidden className="absolute inset-x-0 bottom-0 z-30 flex h-[84px] items-start justify-around border-t border-hair-d bg-graphite px-4 pt-2">
        {TABS.map(({ label, Icon }, i) => (
          <span key={label} className={`flex w-16 flex-col items-center gap-1 text-12 ${i === 0 ? "text-arctic" : "text-fg-3"}`}>
            <Icon size={24} />
            {label}
          </span>
        ))}
      </nav>
    </div>
  );
}

/** Mărimea telefonului: cât mai mare, dar întreg pe ecran (pe desktop) și în lățime (pe telefon). */
function useFitScale(ref: React.RefObject<HTMLDivElement | null>) {
  const [scale, setScale] = useState(0.86);
  useEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const w = window.innerWidth;
      const byW = (w - 48) / 414;
      const byH = w >= 1024 ? (window.innerHeight - top - 24) / 868 : 1; // 24 = marginea de jos a conținutului
      setScale(Math.max(0.6, Math.min(1, byW, byH)));
    };
    const id = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", fit);
    };
  }, [ref]);
  return scale;
}

const STEPS = [
  { t: "Cardul", d: "stă pe ecranul principal al aplicației: cea mai rapidă coadă și cât de aglomerat e la scenă." },
  { t: "Apasă pe card", d: "în telefon: se deschid toate cozile și zonele, pe două tab-uri." },
];

const SEES = [
  { Icon: Clock, t: "Minute de așteptare, de la cea mai rapidă coadă" },
  { Icon: Users, t: "Cât de aglomerat e, în cuvinte: liber, aglomerat, foarte aglomerat" },
  { Icon: EyeOff, t: "Fără imagini și fără fețe: doar cifre" },
];

/** Numărul unui pas, în cercul din cardurile cu cifre ale lui Flo (32 px, Polar, bordură fină). */
const StepNo = ({ n }: { n: number }) => (
  <span className="grid size-8 shrink-0 place-items-center rounded-full border border-o-line bg-polar text-[13px] font-semibold text-graphite">{n}</span>
);

export default function FanShowcase() {
  const phone = useRef<HTMLDivElement>(null);
  const scale = useFitScale(phone);

  return (
    <div className="grid items-center gap-4 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <section className={`${CARD_L} flex flex-col gap-6 p-6`} {...anim(0)}>
        <div className="flex flex-col gap-2">
          <p className="text-[13.5px] font-medium text-o-text-2">Widget pentru aplicația festivalului</p>
          <h2 className="text-balance text-24 font-semibold tracking-[-0.02em]">Cât aștepți și cât de aglomerat e, direct în aplicația festivalului.</h2>
          <p className="text-pretty text-14 text-o-text-2">
            Fanul nu descarcă nimic în plus: festivalul pune <span className="whitespace-nowrap">widget-ul VISUALIZE</span> în aplicația lui, iar cifrele vin live de la camere.
          </p>
        </div>
        <ol className="flex flex-col gap-4">
          {STEPS.map(({ t, d }, i) => (
            <li key={t} className="flex items-start gap-4">
              <StepNo n={i + 1} />
              <p className="pt-1.5 text-14">
                <span className="font-semibold">{t}</span> <span className="text-o-text-2">{d}</span>
              </p>
            </li>
          ))}
        </ol>
        <p className="text-12 text-o-text-3">Echovale e un festival inventat pentru demo.</p>
      </section>

      <div ref={phone} className="mx-auto xl:self-start" {...anim(1)}>
        <PhoneFrame scale={scale} screenBg="#1D1D1F">
          <FestivalApp />
        </PhoneFrame>
      </div>

      <section className="flex flex-col gap-4">
        <div className={`${CARD_L} flex flex-col gap-4 p-6`} {...anim(2)}>
          <div className="flex flex-col gap-1">
            <p className="text-[13.5px] font-medium text-o-text-2">Integrare</p>
            <h2 className="text-16 font-semibold">Un rând de cod în aplicația festivalului</h2>
          </div>
          <pre className="overflow-x-auto rounded-xl bg-graphite p-4 font-mono text-12 leading-relaxed text-polar">
            {`<iframe src="https://<server>/embed/fan\n  ?view=card&accent=${ACCENT}"\n  width="100%"></iframe>`}
          </pre>
          <ul className="flex flex-col gap-2 text-[13px] text-o-text-2">
            <li>
              Ecranul întreg:{" "}
              <a className="font-semibold text-electric hover:underline hover:underline-offset-4" href={`/embed/fan?view=full&accent=${ACCENT}`}>
                /embed/fan?view=full
              </a>
            </li>
            <li>
              Culoarea festivalului: <code className="font-mono text-12 text-graphite">?accent=</code>
            </li>
            <li>
              Date brute: <code className="font-mono text-12 text-graphite">GET /state</code>, <code className="font-mono text-12 text-graphite">WS /ws</code>
            </li>
          </ul>
        </div>
        <div className={`${CARD_L} flex flex-col gap-4 p-6`} {...anim(3)}>
          <p className="text-[13.5px] font-medium text-o-text-2">Ce vede fanul</p>
          <ul className="flex flex-col gap-4">
            {SEES.map(({ Icon, t }) => (
              <li key={t} className="flex items-center gap-4 text-14">
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-o-line bg-polar text-graphite">
                  <Icon size={15} strokeWidth={2} />
                </span>
                <span className="text-o-text-2">{t}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

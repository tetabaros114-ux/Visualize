"use client";

import { useEffect, useRef, useState } from "react";
import { WIDGET_MSG, type WidgetMessage } from "@/components/FanEmbed";
import PhoneFrame from "@/components/PhoneFrame";
import { CARD_LIGHT, EASE, EYEBROW } from "@/components/vz";

/* Experiența fanului (/fan): widget-ul VISUALIZE în aplicația unui festival INVENTAT („Echovale”,
   fără numele sau logo-ul unui festival real), într-un telefon desenat în CSS. Pe ecranul principal
   al aplicației stă cardul (iframe /embed/fan?view=card); apăsarea lui deschide ecranul întreg
   (iframe /embed/fan?view=full), cu bara de sus a aplicației gazdă („←”). Accentul se poate comuta
   între culoarea festivalului și a VISUALIZE, ca să se vadă personalizarea. */

const APP_BG = "#131217";
/** Culoarea aplicației gazdă (festivalul inventat); widget-ul o ia doar dacă accentul e al festivalului. */
const FEST = "#7c5cff";
const ACCENTS = [
  { id: "7c5cff", label: "Echovale (festivalul)" },
  { id: "0e84f2", label: "VISUALIZE" },
];

/** Logo-ul festivalului inventat: trei arce, ca un ecou. */
function EchovaleMark({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 28 28" className="size-7" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <path d="M6 20a8 8 0 0 1 0-12" opacity="0.45" />
      <path d="M11 17a4 4 0 0 1 0-6" opacity="0.75" />
      <circle cx="16" cy="14" r="2.2" fill={color} stroke="none" />
      <path d="M21 11a4 4 0 0 1 0 6" opacity="0.75" />
      <path d="M26 8a8 8 0 0 1 0 12" opacity="0.45" />
    </svg>
  );
}

const TabIcon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

const TABS = [
  { label: "Acasă", d: "M4 10.5L12 4l8 6.5V20h-5v-5.5H9V20H4z" },
  { label: "Program", d: "M5 6h14v14H5zM5 10h14M9 3.5V7M15 3.5V7" },
  { label: "Hartă", d: "M9 4l6 2.5 5-2v14l-5 2-6-2.5-5 2v-14zM9 4v14M15 6.5v14" },
  { label: "Bilet", d: "M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v10" },
];

/** Aplicația festivalului inventat, pe ecranul telefonului (390 × 844). */
function FestivalApp({ accent }: { accent: string }) {
  const color = FEST;
  const [open, setOpen] = useState(false);
  const [cardH, setCardH] = useState(206);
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

  const sys = { fontFamily: "ui-sans-serif, -apple-system, system-ui, sans-serif" };

  return (
    <div className="absolute inset-0 text-white" style={sys}>
      {/* ecranul principal al aplicației */}
      <div inert={open} className="absolute inset-0 overflow-y-auto pb-[96px] pt-[54px] [scrollbar-width:none]">
        <header className="flex items-center justify-between px-5 pb-1 pt-2">
          <div className="flex items-center gap-2">
            <EchovaleMark color={color} />
            <span className="text-[15px] font-black tracking-[0.18em]">ECHOVALE</span>
          </div>
          <span className="grid size-9 place-items-center rounded-full bg-white/[0.08]" aria-hidden>
            <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" />
            </svg>
          </span>
        </header>

        <div className="px-5 pb-4 pt-3">
          <p className="text-[13px] font-medium text-white/55">Sâmbătă · Ziua 2 din 3</p>
          <p className="mt-0.5 text-[30px] font-bold tracking-[-0.02em]">Bună seara!</p>
        </div>

        {/* widget-ul VISUALIZE: cardul (4.1), 16 px pe fiecare parte */}
        <div className="px-4">
          <iframe
            ref={card}
            key={`card-${accent}`}
            src={`/embed/fan?view=card&accent=${accent}`}
            title="Widget VISUALIZE: acum la festival"
            className="block w-full border-0 transition-[height] duration-300"
            style={{ height: cardH, colorScheme: "normal" }}
          />
        </div>

        <div className="mx-4 mt-4 overflow-hidden rounded-[20px] p-4" style={{ background: `linear-gradient(135deg, ${color}33, ${color}10 60%, transparent), rgba(255,255,255,0.05)` }}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em]" style={{ color }}>
            Urmează pe Scena mare
          </p>
          <div className="mt-2 flex items-end justify-between">
            <div>
              <p className="text-[19px] font-bold">Concertul de închidere</p>
              <p className="text-[13px] text-white/55">Ușile spre față se deschid la 22:00</p>
            </div>
            <p className="text-[26px] font-bold tabular-nums">22:30</p>
          </div>
        </div>

        <div className="mx-4 mt-3 grid grid-cols-2 gap-3">
          {[
            ["Harta festivalului", "M9 4l6 2.5 5-2v14l-5 2-6-2.5-5 2v-14z"],
            ["Programul meu", "M5 6h14v14H5zM5 10h14M9 3.5V7M15 3.5V7"],
          ].map(([t, d]) => (
            <div key={t} className="rounded-[20px] bg-white/[0.05] p-4">
              <span className="grid size-9 place-items-center rounded-xl" style={{ background: `${color}26`, color }}>
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={d} />
                </svg>
              </span>
              <p className="mt-3 text-[15px] font-semibold">{t}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ecranul întreg al widget-ului (4.2), deschis de aplicație ca un ecran nou */}
      <div
        inert={!open}
        aria-hidden={!open}
        className={`absolute inset-0 z-20 flex flex-col pb-[84px] pt-[54px] transition-transform duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "translate-x-0" : "translate-x-full"}`}
        style={{ background: APP_BG }}
      >
        <div className="flex h-[48px] shrink-0 items-center gap-1 px-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Înapoi în aplicația festivalului"
            className="grid size-10 place-items-center rounded-full transition-colors hover:bg-white/[0.08] focus-visible:outline-2"
            style={{ color, outlineColor: color }}
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <p className="text-[17px] font-semibold">Cozi și aglomerație</p>
        </div>
        <iframe
          key={`full-${accent}`}
          src={`/embed/fan?view=full&accent=${accent}`}
          title="Widget VISUALIZE: cozi și aglomerație"
          className="block w-full flex-1 border-0"
          style={{ colorScheme: "normal" }}
        />
      </div>

      {/* bara de tab-uri a aplicației */}
      <nav aria-hidden className="absolute inset-x-0 bottom-0 z-30 flex h-[84px] items-start justify-around border-t border-white/[0.08] px-4 pt-2 backdrop-blur-xl" style={{ background: `${APP_BG}e6` }}>
        {TABS.map((t, i) => (
          <span key={t.label} className="flex w-16 flex-col items-center gap-1 text-[10px] font-medium" style={{ color: i === 0 ? color : "rgba(255,255,255,0.5)" }}>
            <TabIcon d={t.d} />
            {t.label}
          </span>
        ))}
      </nav>
    </div>
  );
}

export default function FanShowcase() {
  const [accent, setAccent] = useState(ACCENTS[0].id);

  return (
    <main className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-5 py-6 md:px-8 lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-16">
      <div className="mx-auto">
        <PhoneFrame screenBg={APP_BG}>
          <FestivalApp accent={accent} />
        </PhoneFrame>
      </div>

      <section className="flex min-w-0 max-w-xl flex-col gap-6">
        <div>
          <p className={`${EYEBROW} text-muted`}>Experiența fanului</p>
          <h1 className="mt-3 text-balance text-[2.1rem] font-extrabold leading-[1.05] tracking-[-0.02em] md:text-[2.75rem]">
            Cât aștepți și cât de aglomerat e, <span className="text-electric">direct în aplicația festivalului.</span>
          </h1>
          <p className="mt-4 text-pretty text-[17px] leading-relaxed text-muted">
            Fanul nu descarcă nimic în plus: festivalul pune widget-ul în aplicația lui, iar cifrele vin live de la camere.
            Doar cifre și cuvinte, niciodată imagini.
          </p>
        </div>

        <ol className="flex flex-col gap-3">
          {[
            ["Cardul", "stă pe ecranul principal: cea mai rapidă coadă și cât de aglomerat e la scenă."],
            ["Apasă pe card", "în telefon: se deschid toate cozile și zonele, pe două tab-uri."],
          ].map(([t, d], i) => (
            <li key={t} className="flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-graphite text-sm font-semibold text-white">{i + 1}</span>
              <p className="pt-1 leading-relaxed">
                <b className="font-semibold">{t}</b> {d}
              </p>
            </li>
          ))}
        </ol>

        <div className={`p-5 ${CARD_LIGHT}`}>
          <p id="accent-label" className="text-sm font-semibold">
            Widget-ul ia culoarea festivalului
          </p>
          <div role="radiogroup" aria-labelledby="accent-label" className="mt-3 inline-flex rounded-full bg-polar p-1 ring-1 ring-inset ring-graphite/[0.06]">
            {ACCENTS.map((a) => {
              const on = a.id === accent;
              return (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setAccent(a.id)}
                  className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition-[background-color,box-shadow] duration-200 ${EASE} focus-visible:outline-2 focus-visible:outline-electric ${
                    on ? "bg-white shadow-[0_1px_3px_rgba(29,29,31,0.12)]" : "text-muted hover:text-graphite"
                  }`}
                >
                  <span aria-hidden className="size-3 rounded-full" style={{ background: `#${a.id}` }} />
                  {a.label}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-sm text-muted">
            Accentul e un parametru (<code className="font-mono text-[13px] text-graphite">?accent=</code>), ca widget-ul să pară parte din
            aplicația lor. Echovale e un festival inventat pentru demo.
          </p>
        </div>

        <div className={`p-5 ${CARD_LIGHT}`}>
          <p className="text-sm font-semibold">Integrare într-un rând</p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-graphite p-4 font-mono text-[13px] leading-relaxed text-polar">
            {`<iframe src="https://<server>/embed/fan?view=card&accent=${accent}"\n        width="100%" height="206"></iframe>`}
          </pre>
          <p className="mt-3 text-sm text-muted">
            Ecranul întreg: <a className="font-medium text-graphite underline underline-offset-2 hover:text-electric" href={`/embed/fan?view=full&accent=${accent}`}>/embed/fan?view=full</a>
            {" · "}date brute: <code className="font-mono text-[13px] text-graphite">GET /state</code>, <code className="font-mono text-[13px] text-graphite">WS /ws</code>
          </p>
        </div>
      </section>
    </main>
  );
}

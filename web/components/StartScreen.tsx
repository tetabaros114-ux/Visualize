"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "@/components/icons";
import { ORG_PAGES, type PageId } from "@/components/org/pages";
import { EngineLive } from "@/components/StartLive";

/* Ecranul de pe pagina de start: platforma adevărată (/ops), live, într-un iframe micșorat. Stă aplecat
   pe față și se îndreaptă pe măsură ce dai scroll (--p de la 0 la 1, în app/start.css). Arată pe rând paginile
   platformei (o secvență: Acasă → Mulțime → Toalete → Standuri), prin linkurile din meniul ei, fără să
   reîncarce pagina; secvența stă pe loc cât ții mouse-ul pe ecran sau cât ecranul nu se vede.
   Fără Camere: acolo e și clipul cu oameni reali. */

const TOUR: PageId[] = ["acasa", "multime", "toalete", "standuri"];
const STEPS = TOUR.map((id) => ORG_PAGES.find((p) => p.id === id)!);
const W = 1440; // platforma, la mărimea unui laptop
const H = 900;
const STEP_MS = 7000;
const TICK_MS = 100;

export default function StartScreen() {
  const outerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const elapsed = useRef(0);
  const [scale, setScale] = useState(0);
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [hover, setHover] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabHidden, setTabHidden] = useState(false);
  const page = STEPS[step];

  // înclinarea: 0 cât ecranul e unde l-a pus pagina, 1 după ce urcă spre partea de sus a ferestrei
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.setProperty("--p", "1");
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      const top = el.getBoundingClientRect().top;
      const start = Math.min(top + window.scrollY, vh * 0.85);
      const end = Math.min(vh * 0.2, start - 1);
      const p = Math.min(1, Math.max(0, (start - top) / (start - end)));
      el.style.setProperty("--p", p.toFixed(3));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  // platforma e desenată la 1440 × 900 și micșorată la lățimea ecranului
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // secvența se oprește cât ecranul nu se vede sau fila e în spate
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const paused = hover || !inView || tabHidden;
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      elapsed.current += TICK_MS;
      if (elapsed.current >= STEP_MS) {
        elapsed.current = 0;
        setStep((s) => (s + 1) % STEPS.length);
      }
      setProgress(elapsed.current / STEP_MS);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [paused]);

  // pagina nouă se deschide prin meniul platformei din iframe (navigare fără reîncărcare)
  useEffect(() => {
    const f = frameRef.current;
    if (!f) return;
    const href = STEPS[step].href;
    try {
      const doc = f.contentDocument;
      const path = f.contentWindow?.location.pathname.replace(/\.html$/, "");
      if (path === href) return;
      const a = doc?.querySelector<HTMLAnchorElement>(`nav.main-nav a[href="${href}"]`);
      if (a) a.click();
      else f.src = href;
    } catch {
      f.src = href;
    }
  }, [step]);

  const choose = (i: number) => {
    elapsed.current = 0;
    setProgress(0);
    setStep(i);
  };

  return (
    <div ref={outerRef} className="mx-auto w-full max-w-[1120px]">
      <div className="st-stage">
        <figure
          className="st-tilt relative overflow-hidden bg-white"
          aria-label="Platforma VISUALIZE, live"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
        >
          <div className="grid h-10 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-o-line px-4">
            <span aria-hidden className="flex gap-2">
              <i className="size-2 rounded-full bg-o-line-2" />
              <i className="size-2 rounded-full bg-o-line-2" />
              <i className="size-2 rounded-full bg-o-line-2" />
            </span>
            <span className="inline-flex items-center gap-2 text-[13px] font-medium text-o-text-2">
              <page.Icon size={14} strokeWidth={1.75} aria-hidden />
              Platforma festivalului · {page.label}
            </span>
            <span className="hidden justify-self-end scale-[0.875] sm:inline-flex">
              <EngineLive />
            </span>
          </div>
          <div ref={bodyRef} className="relative aspect-[16/10] overflow-hidden bg-polar">
            <div inert className="pointer-events-none absolute inset-0">
              {scale > 0 && (
                <iframe
                  ref={frameRef}
                  src={STEPS[0].href}
                  title="Platforma VISUALIZE"
                  tabIndex={-1}
                  className="absolute left-0 top-0 origin-top-left border-0"
                  style={{ width: W, height: H, transform: `scale(${scale})` }}
                />
              )}
            </div>
            <div aria-hidden className="st-veil" />
            <Link
              href={page.href}
              aria-label={`Deschide ${page.label} în platformă`}
              className="st-link absolute inset-0 grid place-items-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-electric"
            >
              <span className="st-open inline-flex h-10 items-center gap-2 rounded-full bg-graphite px-4 text-14 font-semibold text-white shadow-[0_16px_32px_-12px_rgba(29,29,31,0.5)]">
                Deschide {page.label} <ArrowRight size={16} strokeWidth={1.75} />
              </span>
            </Link>
          </div>
        </figure>
      </div>

      <div className="mt-6 flex justify-center">
        <div role="group" aria-label="Ce arată ecranul" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-o-line bg-white p-1 shadow-[0_1px_2px_rgba(29,29,31,0.04)]">
          {STEPS.map((s, i) => {
            const on = i === step;
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => choose(i)}
                className={`relative inline-flex h-8 shrink-0 items-center gap-2 overflow-hidden rounded-lg px-3 text-[13px] font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-electric sm:px-4 ${
                  on ? "bg-polar text-graphite" : "text-o-text-3 hover:text-graphite"
                }`}
              >
                <s.Icon size={14} strokeWidth={1.75} aria-hidden className="hidden sm:block" />
                {s.label}
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-electric transition-transform duration-100 ease-linear"
                  style={{ transform: `scaleX(${on ? progress : 0})` }}
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

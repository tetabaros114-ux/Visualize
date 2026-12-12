/* Clasele comune ale redesign-ului (12 dec). Modul simplu, fără "use client": îl pot importa și
   componentele de server (din „ui.tsx” ar primi doar referințe de client). Regulile: vezi ui.tsx. */

export const CONTAINER = "mx-auto w-full max-w-[1280px] px-6 md:px-8";

/** Eticheta mică: 12 px, uppercase, 0,08em. Culoarea o pune cine o folosește (secundară). */
export const LABEL = "text-12 font-semibold uppercase tracking-[0.08em]";

const BTN_BASE =
  "group inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold transition-[background-color,border-color,color,transform,opacity] duration-200 ease-out active:scale-[0.98] active:duration-100 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2";
export const BTN_SIZE = { lg: "h-12 px-6 text-16", md: "h-10 px-4 text-14", sm: "h-8 px-3 text-14" } as const;

/** Acțiunea principală (una pe ecran): Electric Blue. */
export const BTN_PRIMARY = `${BTN_BASE} bg-electric text-white hover:bg-electric/90 focus-visible:outline-electric`;
/** Secundar pe light: alb, bordură fină. */
export const BTN_SECONDARY_L = `${BTN_BASE} border border-hair-l bg-white text-graphite shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-black/[0.12] focus-visible:outline-graphite`;
/** Secundar pe graphite. */
export const BTN_SECONDARY_D = `${BTN_BASE} border border-hair-d bg-surface-2 text-polar hover:border-white/[0.16] focus-visible:outline-polar`;
/** Text cu săgeată (linkuri de tip „Deschide →”). */
export const ARROW = "transition-transform duration-200 ease-out group-hover:translate-x-0.5";

export const CARD_L = "rounded-[20px] border border-hair-l bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]";
export const CARD_D = "rounded-[20px] border border-hair-d bg-surface";

/** Segmente (tab-uri, perioade): containerul și butonul. */
export const SEG_L = "inline-flex rounded-xl bg-black/[0.04] p-1";
export const SEG_D = "inline-flex rounded-xl bg-surface-2 p-1";
export const segItem = (on: boolean, dark = false) =>
  `inline-flex h-8 items-center gap-2 rounded-lg px-3 text-14 font-semibold transition-[background-color,color,box-shadow] duration-200 ease-out focus-visible:outline-2 focus-visible:outline-electric ${
    dark
      ? on
        ? "bg-polar text-graphite"
        : "text-fg-2 hover:text-polar"
      : on
        ? "bg-white text-graphite shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
        : "text-muted hover:text-graphite"
  }`;


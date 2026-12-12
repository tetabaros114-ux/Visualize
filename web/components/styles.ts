/* Clasele comune ale tuturor ecranelor, pe tokenurile designului v3 al lui Flo (design/flo_v3/, aceleași
   ca platforma organizatorului din app/(org)/org.css): carduri cu raza 16, bordura #EAEAEE și umbra
   fină; butoane de 40 / 32 / 28 px cu raza 8; segmente ca în machete. Modul simplu, fără "use client":
   îl pot importa și componentele de server (din „ui.tsx” ar primi doar referințe de client). */

export const CONTAINER = "mx-auto w-full max-w-[1280px] px-6 md:px-8";

/** Eticheta mică: 12 px, uppercase, 0,08em. Culoarea o pune cine o folosește (secundară). */
export const LABEL = "text-[11px] leading-4 font-semibold uppercase tracking-[0.07em]";

const BTN_BASE =
  "group inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-[background-color,border-color,color,transform,opacity] duration-200 ease-out active:scale-[0.98] active:duration-100 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2";
export const BTN_SIZE = { lg: "h-10 px-4 text-14", md: "h-8 px-4 text-[13px]", sm: "h-7 px-2 text-12" } as const;

/** Acțiunea principală (una pe ecran): Electric Blue. */
export const BTN_PRIMARY = `${BTN_BASE} border border-electric bg-electric text-white shadow-[0_1px_2px_rgba(14,132,242,0.3),inset_0_1px_0_rgba(255,255,255,0.18)] hover:bg-[#0b77dc] focus-visible:outline-electric`;
/** Secundar pe light: alb, bordură fină. */
export const BTN_SECONDARY_L = `${BTN_BASE} border border-o-line-2 bg-white text-graphite shadow-[0_1px_2px_rgba(29,29,31,0.04)] hover:bg-polar focus-visible:outline-electric`;
/** Secundar pe graphite. */
export const BTN_SECONDARY_D = `${BTN_BASE} border border-hair-d bg-surface-2 text-polar hover:bg-white/[0.08] focus-visible:outline-polar`;
/** Text cu săgeată (linkuri de tip „Deschide →”). */
export const ARROW = "transition-transform duration-200 ease-out group-hover:translate-x-0.5";

export const CARD_L = "rounded-2xl border border-o-line bg-white shadow-[0_1px_2px_rgba(29,29,31,0.04)]";
export const CARD_D = "rounded-2xl border border-hair-d bg-surface";

/** Segmente (tab-uri, perioade): containerul și butonul. */
export const SEG_L = "inline-flex gap-0.5 rounded-[10px] border border-o-line bg-polar p-[3px]";
export const SEG_D = "inline-flex gap-0.5 rounded-[10px] border border-hair-d bg-surface-2 p-[3px]";
export const segItem = (on: boolean, dark = false) =>
  `inline-flex h-[26px] min-w-12 items-center justify-center gap-2 whitespace-nowrap rounded-[7px] border px-2 text-12 font-medium transition-[background-color,color,box-shadow] duration-200 ease-out focus-visible:outline-2 focus-visible:outline-electric ${
    dark
      ? on
        ? "border-transparent bg-polar text-graphite"
        : "border-transparent text-fg-2 hover:text-polar"
      : on
        ? "border-o-line bg-white text-graphite shadow-[0_1px_2px_rgba(29,29,31,0.08)]"
        : "border-transparent text-o-text-3 hover:text-graphite"
  }`;


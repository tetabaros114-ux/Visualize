/* Clasele comune ale ecranelor VISUALIZE, după design/DESIGN_RULES.md: butoane-pastilă cu stări
   (hover urcă 1 px, apăsat 98%, dezactivat 50%), carduri, săgeata care se mută la hover.
   Doar șiruri de clase Tailwind, ca să le poată folosi și componentele de server. */

/** Curba „ease-out quint”: pornește repede, se oprește lin. */
export const EASE = "ease-[cubic-bezier(0.23,1,0.32,1)]";

const BTN = `group inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-[translate,scale,box-shadow,background-color,color] duration-[180ms] ${EASE} hover:-translate-y-px active:translate-y-0 active:scale-[0.98] active:duration-100 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2`;

/** Mărimi: `lg` = butonul obișnuit (~54 px), `md` = în bare și carduri, `sm` = în meniu. */
export const SIZE = {
  lg: "px-6 py-3.5 text-base",
  md: "px-4 py-2 text-sm",
  sm: "h-8 px-3.5 text-[13px]",
} as const;

/* Pe fundal închis (graphite) */
export const BTN_PRIMARY_DARK = `${BTN} bg-polar text-graphite shadow-[0_1px_2px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.6)] hover:bg-white hover:shadow-[0_4px_14px_rgba(0,0,0,0.5),0_0_0_4px_rgba(14,132,242,0.18)] focus-visible:outline-arctic`;
export const BTN_SECONDARY_DARK = `${BTN} bg-white/[0.04] text-polar ring-1 ring-inset ring-white/[0.08] backdrop-blur-sm hover:bg-white/[0.08] hover:ring-white/[0.16] focus-visible:outline-arctic`;

/* Pe fundal luminos (polar / alb) */
export const BTN_PRIMARY_LIGHT = `${BTN} bg-graphite text-white shadow-[0_1px_2px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.12)] hover:shadow-[0_6px_16px_rgba(29,29,31,0.22)] focus-visible:outline-electric`;
export const BTN_SECONDARY_LIGHT = `${BTN} bg-white text-graphite ring-1 ring-inset ring-graphite/10 hover:ring-graphite/25 hover:shadow-[0_4px_12px_rgba(29,29,31,0.08)] focus-visible:outline-electric`;

/** Săgeata din butoane și carduri: se mută 3 px la dreapta la hover (pe `group`). */
export const ARROW = `transition-transform duration-300 ${EASE} group-hover:translate-x-[3px]`;

/** Card obișnuit pe graphite: suprafață alb 4%, bordură 8%, fără umbră. Rază 16 px. */
export const CARD_DARK = "rounded-2xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.08]";
/** Card „de sticlă” pe graphite: lumină în colțul de sus, linie de lumină sus, umbră lungă. Rază 20 px. */
export const GLASS_DARK =
  "rounded-[20px] bg-[radial-gradient(120%_70%_at_0_0,rgba(255,255,255,0.08),transparent_55%),linear-gradient(rgba(255,255,255,0.05),rgba(255,255,255,0.01))] ring-1 ring-inset ring-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_6px_rgba(0,0,0,0.35),0_22px_44px_-14px_rgba(0,0,0,0.75)]";
/** Card pe luminos: alb, bordură fină, umbră foarte mică. Rază 16 px. */
export const CARD_LIGHT = "rounded-2xl bg-white ring-1 ring-inset ring-graphite/[0.06] shadow-[0_1px_2px_rgba(29,29,31,0.04)]";

/** Eticheta de deasupra unui titlu. */
export const EYEBROW = "text-[13px] font-semibold uppercase tracking-[0.08em]";

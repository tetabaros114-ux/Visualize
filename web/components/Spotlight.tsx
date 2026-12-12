"use client";

import { useRef } from "react";

/** „Lanterna” din DESIGN_RULES: o lumină rotundă urmărește cursorul în card, iar bordura se aprinde
 *  lângă cursor. Oprită pe ecrane tactile (fără hover). Cardul își dă singur fundalul și raza prin
 *  `className`; conținutul vine în `children`. `rgb` = culoarea luminii („r,g,b”). */
export default function Spotlight({
  children,
  className = "",
  rgb = "14,132,242",
}: {
  children: React.ReactNode;
  className?: string;
  rgb?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  const layer =
    "pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100 [@media(hover:none)]:hidden";
  return (
    <div ref={ref} onPointerMove={move} className={`group/spot relative isolate ${className}`}>
      <span
        aria-hidden
        className={`${layer} -z-10`}
        style={{ background: `radial-gradient(420px circle at var(--mx,50%) var(--my,50%), rgba(${rgb},0.16), transparent 50%)` }}
      />
      <span
        aria-hidden
        className={`${layer} z-10`}
        style={{
          padding: 1,
          background: `radial-gradient(280px circle at var(--mx,50%) var(--my,50%), rgba(${rgb},0.8), transparent 60%)`,
          WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          mask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)",
        }}
      />
      {children}
    </div>
  );
}

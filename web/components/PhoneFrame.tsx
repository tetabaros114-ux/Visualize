"use client";

import { useNow } from "@/lib/engine";

/** Un telefon de tip iPhone desenat în CSS/SVG (fără logo): ramă de titan, butoane laterale, Dynamic
 *  Island, bara de status (ora reală, semnal, Wi-Fi, baterie) și indicatorul de jos. Ecranul are
 *  390 × 844 (mărimea de lucru din specificație); `scale` micșorează tot telefonul, cu tot cu locul
 *  ocupat în pagină. Conținutul ecranului vine în `children` și începe sub bara de status (54 px). */
export default function PhoneFrame({ children, scale = 0.82, screenBg = "#000" }: { children: React.ReactNode; scale?: number; screenBg?: string }) {
  const now = useNow(15000);
  const time = now ? new Date(now).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" }) : "";
  const W = 414;
  const H = 868;
  const side = "absolute w-[4px] bg-[linear-gradient(90deg,#2b2b2f,#6a6a70,#2b2b2f)]";

  return (
    <div className="relative shrink-0" style={{ width: W * scale, height: H * scale }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${scale})` }}>
        {/* butoanele laterale: acțiune + volum (stânga), pornire (dreapta) */}
        <span aria-hidden className={`${side} -left-[3px] top-[148px] h-[34px] rounded-l-[3px]`} />
        <span aria-hidden className={`${side} -left-[3px] top-[208px] h-[64px] rounded-l-[3px]`} />
        <span aria-hidden className={`${side} -left-[3px] top-[284px] h-[64px] rounded-l-[3px]`} />
        <span aria-hidden className={`${side} -right-[3px] top-[236px] h-[102px] rounded-r-[3px]`} />

        {/* rama de titan → bezelul negru → ecranul */}
        <div className="absolute inset-0 rounded-[66px] bg-[linear-gradient(140deg,#6c6c72_0%,#38383c_18%,#222225_50%,#3c3c41_82%,#76767c_100%)] p-[4px] shadow-[0_0_0_1px_rgba(0,0,0,0.55),0_50px_90px_-30px_rgba(29,29,31,0.55),0_24px_40px_-24px_rgba(29,29,31,0.5)]">
          <div className="h-full w-full rounded-[62px] bg-black p-[8px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
            <div className="relative h-[844px] w-[390px] overflow-hidden rounded-[54px]" style={{ background: screenBg }}>
              {children}

              {/* bara de status */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-40 flex h-[54px] items-center justify-between px-[30px] pt-[6px] text-white">
                <span className="w-[84px] text-center text-[17px] font-semibold tracking-[-0.01em] tabular-nums" style={{ fontFamily: "ui-sans-serif, -apple-system, system-ui, sans-serif" }} suppressHydrationWarning>
                  {time}
                </span>
                <span className="flex w-[84px] items-center justify-center gap-[6px]" aria-hidden>
                  {/* semnal */}
                  <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
                    <rect x="0" y="8" width="3" height="4" rx="1" />
                    <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
                    <rect x="10" y="3" width="3" height="9" rx="1" />
                    <rect x="15" y="0" width="3" height="12" rx="1" />
                  </svg>
                  {/* Wi-Fi */}
                  <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor">
                    <path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.2-1.2A10.4 10.4 0 0 0 8 .5 10.4 10.4 0 0 0 .6 3.5l1.2 1.2A8.7 8.7 0 0 1 8 2.2z" />
                    <path d="M8 5.6c1.5 0 2.8.6 3.8 1.5L13 5.9A7 7 0 0 0 8 3.9a7 7 0 0 0-5 2l1.2 1.2c1-.9 2.3-1.5 3.8-1.5z" />
                    <path d="M8 9c.6 0 1.1.2 1.5.6L8 11.5 6.5 9.6c.4-.4.9-.6 1.5-.6z" />
                  </svg>
                  {/* baterie */}
                  <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
                    <rect x="0.5" y="0.5" width="23" height="12" rx="3.8" stroke="currentColor" strokeOpacity="0.4" />
                    <rect x="2" y="2" width="17" height="9" rx="2.4" fill="currentColor" />
                    <path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2z" fill="currentColor" fillOpacity="0.45" />
                  </svg>
                </span>
              </div>

              {/* Dynamic Island */}
              <div aria-hidden className="absolute left-1/2 top-[11px] z-50 flex h-[37px] w-[126px] -translate-x-1/2 items-center justify-end rounded-full bg-black pr-[14px]">
                <span className="size-[11px] rounded-full bg-[radial-gradient(circle_at_35%_35%,#2d3550,#0b0d14_70%)] ring-1 ring-white/[0.04]" />
              </div>

              {/* indicatorul de jos */}
              <div aria-hidden className="pointer-events-none absolute bottom-[8px] left-1/2 z-50 h-[5px] w-[139px] -translate-x-1/2 rounded-full bg-white/85" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

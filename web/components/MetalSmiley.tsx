"use client";

import { useId, useRef, useState } from "react";

/* Fața din brandul lui Flo (FACE ICON FULL: doi ochi-steluță și zâmbetul), din metal albastru lucios, 3D,
   desenată doar cu SVG: un filtru îi dă volumul (relief + lumină difuză + reflexe ca la crom), grosimea
   (copii ale formei, coborâte câte puțin, în bleumarin) și umbra albastră. Filtrul se aplică peste tot
   grupul, deci lumina și grosimea stau pe loc cât ochii se rotesc.
   Animația (start.css, st-smile): ochii se rotesc o dată, departe de locul lor, cât gura sare; apoi ochii
   sar și ei și aterizează în fața finală. După aceea, din când în când, un reflex trece peste metal și fața
   plutește încet. La hover se reia. Fără animații cu prefers-reduced-motion. */

const EYE_L =
  "M106.402 147.696C134.932 186.844 134.408 215.851 115.821 247.513C91.6693 184.44 68.7782 149.511 8.45826 118.456C50.1918 115.506 71.6655 105.341 90.4941 75.5269C87.8103 105.249 89.2355 121.407 106.402 147.696ZM212.784 135.257C171.051 138.207 149.577 148.372 130.748 178.186C133.432 148.464 132.007 132.306 114.84 106.017C86.3101 66.8684 86.8339 37.862 105.421 6.19985C129.573 69.2726 152.464 104.202 212.784 135.257Z";
const EYE_R =
  "M350.402 147.696C378.932 186.844 378.408 215.851 359.821 247.513C335.669 184.44 312.778 149.511 252.458 118.456C294.192 115.506 315.665 105.341 334.494 75.5269C331.81 105.249 333.236 121.407 350.402 147.696ZM456.784 135.257C415.051 138.207 393.577 148.372 374.748 178.186C377.432 148.464 376.007 132.306 358.84 106.017C330.31 66.8684 330.834 37.862 349.421 6.19985C373.573 69.2726 396.464 104.202 456.784 135.257Z";
const MOUTH = "M101 292.996C179.641 340.036 277.385 341.62 357.509 297.153L365 292.996";

/* grosimea: 14 copii ale formei, la câte 1,5 unități una sub alta (fără trepte vizibile pe margini) */
const DEPTH = Array.from({ length: 14 }, (_, i) => i + 1);
/* curba „cromului”: întunecă și luminează pe benzi lumina difuză, ca reflexele unui metal lustruit */
const CHROME = "0 .35 1 .5 .95 1";
const INTRO_MS = 1900;

export default function MetalSmiley({ delay = 0 }: { delay?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [run, setRun] = useState(0);
  // nu repornește cât încă rulează intrarea (timpul e de la deschiderea paginii, ca la animațiile CSS)
  const busyUntil = useRef(delay + INTRO_MS);
  const replay = () => {
    const now = performance.now();
    if (now < busyUntil.current) return;
    busyUntil.current = now + INTRO_MS;
    setRun((r) => r + 1);
  };

  const metal = `${uid}-metal`;
  const sheen = `${uid}-sheen`;
  const shape = `${uid}-shape`;
  const fx = `${uid}-fx`;

  return (
    <span
      aria-hidden
      className="st-smile"
      style={{ "--fl": `${delay + INTRO_MS}ms` } as React.CSSProperties}
      onPointerEnter={replay}
    >
      <svg key={run} viewBox="-30 -30 526 420" focusable="false" style={{ "--dl": `${run ? 0 : delay}ms` } as React.CSSProperties}>
        <defs>
          <linearGradient id={metal} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="345">
            <stop offset="0" stopColor="#D9F6FF" />
            <stop offset=".28" stopColor="#7FD3FF" />
            <stop offset=".5" stopColor="#0E84F2" />
            <stop offset=".56" stopColor="#0A4FA8" />
            <stop offset=".72" stopColor="#3AA6FF" />
            <stop offset="1" stopColor="#A8E6FF" />
          </linearGradient>
          <linearGradient id={sheen} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset=".5" stopColor="#fff" stopOpacity=".85" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id={shape} maskUnits="userSpaceOnUse" x="-30" y="-30" width="526" height="420">
            <path d={EYE_L} fill="#fff" />
            <path d={EYE_R} fill="#fff" />
            <path d={MOUTH} stroke="#fff" strokeWidth="29" strokeLinecap="round" fill="none" />
          </mask>
          <filter id={fx} filterUnits="userSpaceOnUse" x="-200" y="-200" width="866" height="800" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation="11" result="bump" />
            <feDiffuseLighting in="bump" surfaceScale="15" diffuseConstant="1" lightingColor="#fff" result="diff">
              <feDistantLight azimuth="235" elevation="42" />
            </feDiffuseLighting>
            <feComponentTransfer in="diff" result="chrome">
              <feFuncR type="table" tableValues={CHROME} />
              <feFuncG type="table" tableValues={CHROME} />
              <feFuncB type="table" tableValues={CHROME} />
            </feComponentTransfer>
            <feComposite in="SourceGraphic" in2="chrome" operator="arithmetic" k2=".75" k3=".5" k4="-.24" result="body" />
            <feSpecularLighting in="bump" surfaceScale="15" specularConstant="1.5" specularExponent="30" lightingColor="#fff" result="spec">
              <fePointLight x="40" y="-260" z="360" />
            </feSpecularLighting>
            <feComposite in="body" in2="spec" operator="arithmetic" k2="1" k3="1" result="lit" />
            <feComposite in="lit" in2="SourceAlpha" operator="in" result="top" />
            {DEPTH.map((k) => (
              <feOffset key={k} in="SourceAlpha" dy={k * 1.5} result={`e${k}`} />
            ))}
            <feMerge result="ext">
              {DEPTH.map((k) => (
                <feMergeNode key={k} in={`e${k}`} />
              ))}
            </feMerge>
            <feFlood floodColor="#063A72" />
            <feComposite in2="ext" operator="in" result="side" />
            <feGaussianBlur in="ext" stdDeviation="16" />
            <feOffset dy="26" result="drop" />
            <feFlood floodColor="#0E84F2" floodOpacity=".35" />
            <feComposite in2="drop" operator="in" result="shadow" />
            <feMerge>
              <feMergeNode in="shadow" />
              <feMergeNode in="side" />
              <feMergeNode in="top" />
            </feMerge>
          </filter>
        </defs>
        <g filter={`url(#${fx})`}>
          <g className="st-eye l">
            <g className="st-spin l">
              <path d={EYE_L} fill={`url(#${metal})`} />
            </g>
          </g>
          <g className="st-eye r">
            <g className="st-spin r">
              <path d={EYE_R} fill={`url(#${metal})`} />
            </g>
          </g>
          <g className="st-mouth">
            <path d={MOUTH} stroke={`url(#${metal})`} strokeWidth="29" strokeLinecap="round" fill="none" />
          </g>
          <g mask={`url(#${shape})`}>
            <g transform="rotate(18 233 170)">
              <rect className="st-glint" x="-120" y="-120" width="150" height="600" fill={`url(#${sheen})`} />
            </g>
          </g>
        </g>
      </svg>
    </span>
  );
}

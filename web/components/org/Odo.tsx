"use client";

import { useEffect, useRef, useState } from "react";

/* Odometrul din machetele lui Flo: fiecare cifră e o coloană 0–9 care se derulează la valoarea nouă
   (1 s, cu un blur ușor cât se mișcă). La prima afișare pornește de la zero. Fără pachete: CSS-ul e
   în org.css (.odo / .dg / .dg-c). Cititoarele de ecran primesc doar valoarea. */

const pattern = (v: string) => v.replace(/\d/g, "0");

export default function Odo({ value, className = "", delay = 250 }: { value: string; className?: string; delay?: number }) {
  const [shown, setShown] = useState(() => pattern(value));
  const [rolling, setRolling] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const roll = () => {
      setShown(value);
      setRolling(true);
      timers.push(setTimeout(() => setRolling(false), 550));
    };
    if (first.current) {
      first.current = false;
      timers.push(setTimeout(roll, delay));
    } else if (pattern(shown) !== pattern(value)) {
      // altă formă (mai multe cifre, virgulă mutată): întâi zerourile, apoi derularea
      timers.push(setTimeout(() => setShown(pattern(value)), 0));
      timers.push(setTimeout(roll, 40));
    } else if (shown !== value) {
      timers.push(setTimeout(roll, 0));
    }
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <span className={`odo ${rolling ? "rolling" : ""} ${className}`}>
      <span className="sr-only">{value}</span>
      {[...shown].map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={i} className="dg" aria-hidden>
            <span className="dg-c" style={{ "--d": ch } as React.CSSProperties}>
              {"0123456789".split("").map((n) => (
                <span key={n}>{n}</span>
              ))}
            </span>
          </span>
        ) : (
          <span key={i} className="dg-s" aria-hidden>
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

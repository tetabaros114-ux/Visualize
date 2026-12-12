"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "@/components/icons";

/** Un buton-filtru cu o listă de variante (o singură alegere). „Toate” = null. Esc sau click în
 *  afară închid lista. */
export default function Dropdown<T extends string>({
  label,
  icon,
  value,
  options,
  onChange,
  allLabel = "Toate",
}: {
  label: string;
  icon?: React.ReactNode;
  value: T | null;
  options: { id: T; label: string; count?: number }[];
  onChange: (v: T | null) => void;
  allLabel?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);
  const cur = options.find((o) => o.id === value);
  const pick = (v: T | null) => {
    onChange(v);
    setOpen(false);
  };
  const items: { id: T | null; label: string; count?: number }[] = allLabel ? [{ id: null, label: allLabel }, ...options] : options;
  return (
    <span ref={box} style={{ position: "relative", display: "inline-flex" }}>
      <button
        type="button"
        className="btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-pressed={value != null && allLabel != null}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        {cur && allLabel ? `${label}: ${cur.label}` : (cur?.label ?? label)}
        <ChevronDown size={14} strokeWidth={1.75} />
      </button>
      {open && (
        <span id={id} role="listbox" aria-label={label} className="pop dd">
          {items.map((o) => (
            <button key={o.id ?? "*"} type="button" role="option" aria-selected={o.id === value} className="dd-o" onClick={() => pick(o.id)}>
              <span className="sp">{o.label}</span>
              {o.count != null && <span className="t3">{o.count}</span>}
              <span className="dd-c" aria-hidden>
                {o.id === value && <Check size={14} strokeWidth={2} />}
              </span>
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

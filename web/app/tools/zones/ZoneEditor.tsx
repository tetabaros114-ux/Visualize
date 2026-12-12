"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { engineLocalUrl } from "@/lib/engine";

type Pt = [number, number];
type ZoneType = "queue" | "corridor" | "front" | "inside" | "restricted" | "crowd" | "area" | "exclude";
type LineType = "service_line" | "entry" | "boundary" | "count";
type Dir = "up" | "down" | "left" | "right";
type Zone = { id: string; type: ZoneType; polygon: Pt[]; area_m2?: number };
type Line = { id: string; type: LineType; points: Pt[]; in_direction: Dir; zone?: string };
type Tool = { kind: "zone"; type: ZoneType } | { kind: "line"; type: LineType };

const COLORS: Record<string, string> = {
  queue: "#ffc800", corridor: "#00c8ff", front: "#ffff00", inside: "#00ff00",
  restricted: "#ff3030", crowd: "#ff00ff", area: "#c8c8c8", service_line: "#ffffff", exclude: "#a78bfa",
};
const TOOLS: { label: string; tool: Tool }[] = [
  { label: "Zonă queue", tool: { kind: "zone", type: "queue" } },
  { label: "Linie service_line", tool: { kind: "line", type: "service_line" } },
  { label: "Zonă corridor", tool: { kind: "zone", type: "corridor" } },
  { label: "Zonă front", tool: { kind: "zone", type: "front" } },
  { label: "Zonă inside", tool: { kind: "zone", type: "inside" } },
  { label: "Zonă restricted", tool: { kind: "zone", type: "restricted" } },
  { label: "Zonă crowd", tool: { kind: "zone", type: "crowd" } },
  { label: "Zonă exclude", tool: { kind: "zone", type: "exclude" } },
];
const PREFIX: Partial<Record<ZoneType, string>> = { queue: "Q", restricted: "R", crowd: "C", area: "A", exclude: "X" };
const DIRS: { v: Dir; label: string }[] = [
  { v: "up", label: "sus ↑" }, { v: "down", label: "jos ↓" },
  { v: "left", label: "stânga ←" }, { v: "right", label: "dreapta →" },
];
const ARROW: Record<Dir, Pt> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

const noopSubscribe = () => () => {};

function nextZoneId(zones: Zone[], type: ZoneType) {
  const p = PREFIX[type];
  if (!p) return type; // corridor / front / inside: un singur exemplar
  const used = new Set(zones.map((z) => z.id));
  let i = 1;
  while (used.has(`${p}${i}`)) i++;
  return `${p}${i}`;
}

function nextLineId(lines: Line[], type: LineType, zone?: string) {
  const base = type === "service_line" && zone ? `${zone}_served` : zone ? `${zone}_${type}` : type;
  const used = new Set(lines.map((l) => l.id));
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}${i}`;
  return id;
}

export default function ZoneEditor() {
  const params = useSearchParams();
  const camera = params.get("camera") ?? "";
  const [t, setT] = useState(Number(params.get("t") ?? 0));
  const [tInput, setTInput] = useState(String(params.get("t") ?? 0));
  const [size, setSize] = useState<[number, number] | null>(null);
  const [savedSize, setSavedSize] = useState<[number, number] | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [tool, setTool] = useState<Tool>(TOOLS[0].tool);
  const [pts, setPts] = useState<Pt[]>([]);
  const [dir, setDir] = useState<Dir>("up");
  const [area, setArea] = useState("");
  const [hasGround, setHasGround] = useState(false); // fișierul are calibrarea solului (params.ground)
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [imgErr, setImgErr] = useState<string | null>(null);
  const [pxPerUnit, setPxPerUnit] = useState(1); // pixeli de ecran pe pixel de cadru
  const imgRef = useRef<HTMLImageElement>(null);
  // Imaginea se creează doar în browser: așa onLoad e atașat înainte să se încarce cadrul
  // (altfel, dacă se încarcă înainte de hidratare, stratul de desen nu mai apare).
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  useEffect(() => {
    if (!camera) return;
    fetch(`${engineLocalUrl()}/zones/${camera}`)
      .then((r) => r.json())
      .then((d) => {
        setZones(d.zones ?? []);
        setLines(d.lines ?? []);
        setSavedSize(d.frame_size ?? null);
        setHasGround(Boolean(d.params?.ground));
      })
      .catch(() => setMsg({ text: "Engine-ul nu răspunde (pornește uvicorn pe portul 8000).", ok: false }));
  }, [camera]);

  const measure = useCallback(() => {
    const img = imgRef.current;
    if (img && img.naturalWidth) setPxPerUnit(img.clientWidth / img.naturalWidth);
  }, []);
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const r = (px: number) => px / pxPerUnit; // dimensiune de ecran → unități de cadru

  function finishZone(points: Pt[]) {
    if (tool.kind !== "zone") return;
    if (points.length < 3) return setMsg({ text: "O zonă are nevoie de cel puțin 3 colțuri.", ok: false });
    const z: Zone = { id: nextZoneId(zones, tool.type), type: tool.type, polygon: points };
    if (tool.type === "crowd" && !hasGround) {
      const a = parseFloat(area.replace(",", "."));
      if (!(a > 0)) return setMsg({ text: "Pentru crowd scrie întâi area_m2 (suprafața reală, în m²).", ok: false });
      z.area_m2 = a;
    }
    setZones((zs) => [...zs.filter((x) => x.id !== z.id), z]);
    setPts([]);
    setSelected(z.id);
    setMsg({ text: `Adăugat ${z.id} (${z.type}). Nu uita „Salvează”.`, ok: true });
  }

  function finishLine(points: Pt[]) {
    if (tool.kind !== "line") return;
    const queues = zones.filter((z) => z.type === "queue");
    const zone = queues.at(-1)?.id ?? zones.at(-1)?.id;
    const l: Line = { id: nextLineId(lines, tool.type, zone), type: tool.type, points, in_direction: dir, zone };
    setLines((ls) => [...ls, l]);
    setPts([]);
    setSelected(l.id);
    setMsg({ text: `Adăugat ${l.id} (direcția ${dir}). Nu uita „Salvează”.`, ok: true });
  }

  function onClick(e: React.MouseEvent<SVGSVGElement>) {
    if (!size) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const p: Pt = [
      Math.round(((e.clientX - rect.left) * size[0]) / rect.width * 10) / 10,
      Math.round(((e.clientY - rect.top) * size[1]) / rect.height * 10) / 10,
    ];
    if (tool.kind === "line") {
      const next = [...pts, p];
      if (next.length === 2) finishLine(next);
      else setPts(next);
      return;
    }
    // click lângă primul colț = închide zona
    if (pts.length >= 3 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < r(14)) return finishZone(pts);
    setPts([...pts, p]);
  }

  function deleteShape() {
    if (pts.length) return setPts([]);
    const id = selected ?? lines.at(-1)?.id ?? zones.at(-1)?.id;
    if (!id) return;
    setZones((zs) => zs.filter((z) => z.id !== id));
    setLines((ls) => ls.filter((l) => l.id !== id));
    setSelected(null);
    setMsg({ text: `Șters: ${id}`, ok: true });
  }

  async function save() {
    if (!size) return;
    setMsg({ text: "Se salvează…", ok: true });
    try {
      const res = await fetch(`${engineLocalUrl()}/zones/${camera}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frame_size: size, zones, lines }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail ?? res.statusText);
      setSavedSize(size);
      const areas = Object.entries((d.areas_m2 ?? {}) as Record<string, number>);
      if (areas.length) setZones((zs) => zs.map((z) => (d.areas_m2[z.id] != null ? { ...z, area_m2: d.areas_m2[z.id] } : z)));
      setMsg({
        text: `Salvat: ${d.path} (${d.zones} zone, ${d.lines} linii)` +
          (areas.length ? ` · suprafață calculată: ${areas.map(([id, a]) => `${id} = ${a} m²`).join(", ")}` : ""),
        ok: true,
      });
    } catch (err) {
      setMsg({ text: `Nu s-a salvat: ${(err as Error).message}`, ok: false });
    }
  }

  if (!camera)
    return <p className="p-6">Lipsește camera: /tools/zones?camera=&lt;camera_id&gt;&amp;t=&lt;secunda&gt;</p>;

  const toolKey = (x: Tool) => `${x.kind}:${x.type}`;
  const current = toolKey(tool);
  const curColor = COLORS[tool.type];

  return (
    <main className="flex min-h-screen w-full flex-col gap-4 bg-graphite p-4 text-polar">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="text-xl font-bold">Zone · <span className="font-mono">{camera}</span></h1>
        <form
          className="flex items-center gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            setImgErr(null);
            setT(Number(tInput) || 0);
          }}
        >
          <label htmlFor="t">secunda</label>
          <input id="t" value={tInput} onChange={(e) => setTInput(e.target.value)}
            className="w-24 rounded border border-current/30 bg-transparent px-2 py-1" />
          <button className="rounded border border-current/30 px-2 py-1">Încarcă cadrul</button>
        </form>
        {size && <span className="text-sm opacity-70">cadru {size[0]}×{size[1]} px</span>}
        {savedSize && size && (savedSize[0] !== size[0] || savedSize[1] !== size[1]) && (
          <span className="text-sm text-critical">
            Atenție: zonele salvate sunt pentru {savedSize[0]}×{savedSize[1]}
          </span>
        )}
        <span className="text-sm opacity-60">
          Cadrul nu se salvează pe disc. Cu „Blur” pornit, rămâne neblurat doar pe acest calculator (localhost).
        </span>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {TOOLS.map(({ label, tool: tl }) => (
          <button key={label}
            onClick={() => { setTool(tl); setPts([]); setMsg(null); }}
            className={`rounded-md border px-3 py-1.5 text-sm ${toolKey(tl) === current ? "font-semibold" : "opacity-60"}`}
            style={{ borderColor: COLORS[tl.type], boxShadow: toolKey(tl) === current ? `inset 0 0 0 2px ${COLORS[tl.type]}` : undefined }}
          >
            {label}
          </button>
        ))}
        <span className="mx-2 h-6 w-px bg-current/20" />
        {tool.kind === "zone" && (
          <button onClick={() => finishZone(pts)} className="rounded-md border border-current/30 px-3 py-1.5 text-sm">
            Închide forma
          </button>
        )}
        <button onClick={() => setPts((p) => p.slice(0, -1))} className="rounded-md border border-current/30 px-3 py-1.5 text-sm">
          Anulează ultimul punct
        </button>
        <button onClick={deleteShape} className="rounded-md border border-current/30 px-3 py-1.5 text-sm">
          Șterge forma
        </button>
        <button onClick={save} className="rounded-md bg-electric px-4 py-1.5 text-sm font-semibold text-white">
          Salvează
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        {tool.kind === "zone" ? (
          <span className="opacity-80">
            Click pe fiecare colț al zonei <b>{tool.type}</b>, apoi „Închide forma” (sau click pe primul colț).
            {tool.type === "exclude" &&
              " Oamenii cu picioarele sau cu centrul chenarului în zona exclude sunt ignorați de toate modulele camerei."}
          </span>
        ) : (
          <span className="opacity-80">Două click-uri: capetele liniei de servire (în fața casei).</span>
        )}
        {tool.kind === "line" && (
          <label className="flex items-center gap-2">
            oamenii trec linia spre casă în direcția
            <select value={dir} onChange={(e) => setDir(e.target.value as Dir)}
              className="rounded border border-current/30 bg-graphite px-2 py-1">
              {DIRS.map((d) => <option key={d.v} value={d.v}>{d.label}</option>)}
            </select>
          </label>
        )}
        {tool.kind === "zone" && tool.type === "crowd" && (hasGround ? (
          <span className="text-polar/70">area_m2 se calculează la „Salvează”, din calibrarea solului a camerei</span>
        ) : (
          <label className="flex items-center gap-2">
            area_m2
            <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="ex. 10.5"
              className="w-24 rounded border border-current/30 bg-transparent px-2 py-1" />
          </label>
        ))}
        {msg && <span className={msg.ok ? "text-good" : "text-critical"}>{msg.text}</span>}
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <div className="relative inline-block select-none">
          {mounted && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={`${engineLocalUrl()}/frame/${camera}?t=${t}&raw=1`}
            alt={`Cadrul de la ${t} s`}
            className="block h-auto max-h-[78vh] w-auto max-w-full"
            onLoad={(e) => {
              const img = e.currentTarget;
              setSize([img.naturalWidth, img.naturalHeight]);
              setPxPerUnit(img.clientWidth / img.naturalWidth);
            }}
            onError={() => setImgErr("Cadrul nu se poate încărca (engine pornit? camera există? secunda e în clip?)")}
            draggable={false}
          />
          )}
          {size && (
            <svg viewBox={`0 0 ${size[0]} ${size[1]}`} onClick={onClick}
              className="absolute inset-0 h-full w-full cursor-crosshair">
              {zones.map((z) => (
                <g key={z.id} pointerEvents="none">
                  <polygon points={z.polygon.map((p) => p.join(",")).join(" ")}
                    fill={COLORS[z.type]} fillOpacity={selected === z.id ? 0.35 : 0.2}
                    stroke={COLORS[z.type]} strokeWidth={r(selected === z.id ? 4 : 2)} />
                  <text x={z.polygon[0][0]} y={z.polygon[0][1] - r(6)} fill={COLORS[z.type]}
                    fontSize={r(16)} fontWeight="bold" stroke="#000" strokeWidth={r(3)} paintOrder="stroke">
                    {z.id} ({z.type}{z.area_m2 ? `, ${z.area_m2} m²` : ""})
                  </text>
                </g>
              ))}
              {lines.map((l) => {
                const [a, b] = l.points;
                const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
                const d = ARROW[l.in_direction];
                const L = r(40);
                return (
                  <g key={l.id} pointerEvents="none">
                    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#fff"
                      strokeWidth={r(selected === l.id ? 6 : 4)} />
                    <line x1={m[0]} y1={m[1]} x2={m[0] + d[0] * L} y2={m[1] + d[1] * L} stroke="#fff"
                      strokeWidth={r(3)} markerEnd="url(#arrow)" />
                    <text x={a[0]} y={a[1] - r(8)} fill="#fff" fontSize={r(16)} fontWeight="bold"
                      stroke="#000" strokeWidth={r(3)} paintOrder="stroke">
                      {l.id} → {l.in_direction}
                    </text>
                  </g>
                );
              })}
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#fff" />
                </marker>
              </defs>
              {pts.length > 0 && (
                <>
                  <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none"
                    stroke={curColor} strokeWidth={r(3)} strokeDasharray={`${r(8)} ${r(5)}`} />
                  {pts.map((p, i) => (
                    <circle key={i} cx={p[0]} cy={p[1]} r={r(i === 0 ? 8 : 6)} fill={curColor} stroke="#000" strokeWidth={r(1.5)} />
                  ))}
                </>
              )}
            </svg>
          )}
          {imgErr && <p className="p-4 text-critical">{imgErr}</p>}
        </div>

        <aside className="min-w-56 text-sm">
          <h2 className="mb-2 font-semibold">Forme</h2>
          {zones.length + lines.length === 0 && <p className="opacity-60">Nimic desenat încă.</p>}
          <ul className="flex flex-col gap-1">
            {[...zones.map((z) => ({ id: z.id, label: `${z.type} · ${z.polygon.length} colțuri`, color: COLORS[z.type] })),
              ...lines.map((l) => ({ id: l.id, label: `${l.type} → ${l.in_direction}${l.zone ? ` · ${l.zone}` : ""}`, color: "#fff" }))].map((s) => (
              <li key={s.id}>
                <button onClick={() => setSelected(s.id)}
                  className={`w-full rounded border px-2 py-1 text-left ${selected === s.id ? "border-current" : "border-current/20"}`}>
                  <span className="mr-2 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: s.color }} />
                  <b>{s.id}</b> <span className="opacity-70">{s.label}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 opacity-60">Click pe o formă din listă ca s-o selectezi. „Șterge forma” șterge forma în lucru sau, dacă nu e nimic în lucru, forma selectată (sau ultima).</p>
        </aside>
      </div>
    </main>
  );
}

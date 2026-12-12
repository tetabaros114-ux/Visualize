"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsLeft,
  ChevronsUpDown,
  LifeBuoy,
  Menu,
  Music,
  Plus,
  Settings,
  Toilet,
  Users,
  Utensils,
  Video,
  Volume2,
  VolumeX,
  type Icon,
} from "@/components/icons";
import { useLocalSite } from "@/components/LocalOnly";
import { useAlertFeed, useAlerts, isActive } from "@/lib/alerts";
import { engineUrl, restartCamera, setBlur, type CameraInfo } from "@/lib/engine";
import { useSystem } from "@/lib/history";
import { anim, camStatus, fmt1, useOrg, type Zone } from "@/lib/org";
import { PREF, usePref } from "@/lib/prefs";
import { AlertsColumn } from "./AlertsPanel";
import { Avatar, Dot, InfoButton, Seg } from "./bits";
import { HELP, ORG_PAGES, ROLES, type Page, type PageId } from "./pages";

/* Cadrul comun al site-ului (design v3 al lui Flo): meniul din stânga, bara de sus și coloana
   „Alerte active” din dreapta (doar pe paginile festivalului, în afară de Alerte și Ajutor).
   Toate paginile stau aici, ca un singur produs: ce vede festivalul (Acasă … Camere), raportul pentru
   sponsor (Standuri), widget-ul pentru fani (Aplicația fanilor) și Ajutorul. Controlul Fan / Festival /
   Sponsor din bara de sus arată pentru cine e pagina deschisă. */

const under = (path: string, href: string) => path === href || path.startsWith(href + "/");
function pageOf(pathname: string): Page {
  if (under(pathname, HELP.href)) return HELP;
  return ORG_PAGES.find((p) => (p.href === "/ops" ? pathname === "/ops" : under(pathname, p.href))) ?? ORG_PAGES[0];
}

export const zoneIcon = (z: Pick<Zone, "kind" | "type">): Icon =>
  z.kind === "food" ? Utensils : z.kind === "toilets" ? Toilet : z.type === "crowd" ? Music : Users;

const zoneHref = (z: Zone) => (z.type === "crowd" ? "/ops/multime" : z.kind === "toilets" ? "/ops/toalete" : `/ops/camere?cam=${z.camera_id}`);
const zoneValue = (z: Zone) => (z.unit === "min" ? `${z.value} min` : `${z.ge ? "≥ " : ""}${z.value}`);

/* ---------- Setări: culorile de stare, sunetul, blurul, repornirea demo-ului ---------- */
async function restartAll(): Promise<{ ok: number; total: number }> {
  const r = await fetch(`${engineUrl()}/cameras`, { cache: "no-store" });
  if (!r.ok) throw new Error(`/cameras: ${r.status}`);
  const active = ((await r.json()) as CameraInfo[]).filter((c) => c.running);
  const res = await Promise.allSettled(active.map((c) => restartCamera(c.id)));
  return { ok: res.filter((x) => x.status === "fulfilled" && x.value.ok).length, total: active.length };
}

export function BlurSwitch({ label = "Blur" }: { label?: string }) {
  const { connected, latest, running } = useOrg(5000);
  const [busy, setBusy] = useState(false);
  const st = running.map((c) => camStatus(latest, c.id)).filter((s) => s?.blur_available);
  const available = connected && st.length > 0;
  const on = st.some((s) => s?.blur_on);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="switch"
      disabled={!available || busy}
      title={available ? "Blur pe capete și blur ușor pe tot cadrul, la camerele cu oameni reali (pentru toate ecranele)" : "Nicio cameră cu oameni reali nu rulează acum"}
      onClick={() => {
        setBusy(true);
        setBlur(!on).finally(() => setBusy(false));
      }}
    >
      <span className="sw" aria-hidden />
      {label}
    </button>
  );
}

function SettingsPanel() {
  const [status, setStatus] = usePref(PREF.status, "muted");
  const [sound, setSound] = usePref(PREF.sound, "0");
  const [msg, setMsg] = useState("");
  return (
    <div className="card sys" style={{ gap: 16 }} id="setari">
      <div className="kpi-b">
        <b>Culorile de stare</b>
        <Seg
          label="Culorile de stare"
          value={status === "blue" ? "blue" : "muted"}
          onChange={(v) => setStatus(v)}
          items={[
            { id: "muted", label: "Stinse" },
            { id: "blue", label: "Doar albastre" },
          ]}
        />
      </div>
      <button type="button" role="switch" aria-checked={sound === "1"} className="switch" onClick={() => setSound(sound === "1" ? "0" : "1")}>
        <span className="sw" aria-hidden />
        Sunet la alertele noi
      </button>
      <BlurSwitch label="Blur pe oamenii reali" />
      <div className="kpi-b">
        <button
          type="button"
          className="btn"
          onClick={() => {
            setMsg("Repornesc camerele…");
            restartAll()
              .then(({ ok, total }) => setMsg(total === 0 ? "Nicio cameră nu rulează." : ok === total ? `Gata: ${total} camere de la început.` : `${ok} din ${total} camere au repornit.`))
              .catch(() => setMsg("Engine-ul nu răspunde."));
          }}
        >
          Repornește demo-ul
        </button>
        <span className="t3 s12" role="status" aria-live="polite">
          {msg || "Clipurile o iau de la început, totalurile pornesc de la zero."}
        </span>
      </div>
    </div>
  );
}

/* ---------- meniul din stânga ---------- */
function Sidebar({ active, collapsed, onCollapse, onNavigate }: { active: PageId; collapsed: boolean; onCollapse: () => void; onNavigate: () => void }) {
  const { zones, shownCams, camLabel, nameOf, running, latest } = useOrg(2000);
  const alerts = useAlerts();
  const open = alerts.filter(isActive).length;
  const [zonesOpen, setZonesOpen] = useState(true);
  const [camsOpen, setCamsOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const local = useLocalSite();
  const sys = useSystem();
  const load = sys.data?.load_pct ?? null;
  const fps = running.map((c) => camStatus(latest, c.id)?.proc_fps ?? c.proc_fps ?? 0).filter((f) => f > 0);
  const avgFps = fps.length ? fps.reduce((s, f) => s + f, 0) / fps.length : null;
  const tracked = [...zones].sort((a, b) => Number(b.type === "crowd") - Number(a.type === "crowd"));

  return (
    <aside className="sidebar" aria-label="Meniul platformei">
      <div className="brand" {...anim(0)}>
        <Link href="/" aria-label="VISUALIZE, pagina de start" onClick={onNavigate}>
          {/* logo-ul original al lui Flo (orizontal, color + negru), nemodificat */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logo-hz" src="/brand/logo-color-black.svg" alt="visualize" width={130} height={28} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logo-ic" src="/brand/icon-color.svg" alt="visualize" width={32} height={28} />
        </Link>
        <button type="button" className="col" onClick={onCollapse} aria-label={collapsed ? "Deschide meniul" : "Strânge meniul"} title={collapsed ? "Deschide meniul" : "Strânge meniul"}>
          <ChevronsLeft size={18} strokeWidth={1.75} />
        </button>
      </div>

      <div className="acct" {...anim(1)} title="Contul organizatorului">
        <Avatar />
        <span className="em">Organizator</span>
        <span className="ud" aria-hidden>
          <ChevronsUpDown size={14} strokeWidth={1.75} />
        </span>
      </div>

      <nav className="nav main-nav" aria-label="Paginile" {...anim(2)}>
        {ORG_PAGES.map(({ id, href, label, Icon: I }) => (
          <Link key={id} href={href} className={id === active ? "on" : ""} aria-current={id === active ? "page" : undefined} onClick={onNavigate} title={collapsed ? label : undefined}>
            <I size={18} strokeWidth={1.75} />
            <span className="lbl">{label}</span>
            {id === "alerte" && open > 0 && <span className="nb">{open}</span>}
          </Link>
        ))}
      </nav>

      <div className="divider grpd" {...anim(3)} />

      <div className="grp" {...anim(4)}>
        <div className="grp-h">
          <button type="button" aria-expanded={zonesOpen} onClick={() => setZonesOpen((o) => !o)}>
            {zonesOpen ? <ChevronUp size={16} strokeWidth={1.75} /> : <ChevronDown size={16} strokeWidth={1.75} />}
            Zone urmărite
          </button>
          {local && (
            <Link className="ga" href="/tools/zones" title="Desenează o zonă nouă (doar pe acest calculator)" aria-label="Desenează o zonă nouă">
              <Plus size={16} strokeWidth={1.75} />
            </Link>
          )}
        </div>
        {zonesOpen &&
          (tracked.length ? (
            tracked.map((z) => {
              const I = zoneIcon(z);
              return (
                <Link key={z.key} className="grp-i" href={zoneHref(z)} onClick={onNavigate} title={`${z.name} · ${z.cam}`}>
                  <I size={16} strokeWidth={1.75} />
                  <span className="n">{z.short}</span>
                  <span className="v">{zoneValue(z)}</span>
                </Link>
              );
            })
          ) : (
            <div className="grp-i t3">Nicio zonă nu trimite date.</div>
          ))}
        <div className="grp-h" style={{ marginTop: 4 }}>
          <button type="button" aria-expanded={camsOpen} onClick={() => setCamsOpen((o) => !o)}>
            {camsOpen ? <ChevronUp size={16} strokeWidth={1.75} /> : <ChevronDown size={16} strokeWidth={1.75} />}
            Camere
          </button>
        </div>
        {camsOpen &&
          shownCams.map((c) => (
            <Link key={c.id} className="grp-i" href={`/ops/camere?cam=${c.id}`} onClick={onNavigate} title={nameOf(c.id)}>
              <Dot tone={c.running ? "green" : "grey"} />
              <span className="n">
                {camLabel(c.id)} <span className="t3">{nameOf(c.id)}</span>
              </span>
              {!c.running && <span className="v">oprită</span>}
            </Link>
          ))}
      </div>

      <span className="sp" />

      {settings && <SettingsPanel />}

      {(load != null || avgFps != null) && (
        <div className="card sys" {...anim(5)}>
          <div className="row">
            <b>Procesare live</b>
            <span className="sp" />
            <span className="t2 s12 fw5">{load != null ? `${load}%` : `${fmt1(avgFps!)} cadre/s`}</span>
          </div>
          {load != null ? (
            <div className="ticks" role="img" aria-label={`Procesarea merge la ${load}% din ritmul țintă`} title="Cadrele pe secundă reale față de ținta fiecărei camere (media pe camerele pornite)">
              {Array.from({ length: 32 }, (_, i) => (
                <i key={i} className={i < Math.round((load / 100) * 32) ? "on" : ""} />
              ))}
            </div>
          ) : (
            <span className="t3 s12">
              {running.length} {running.length === 1 ? "cameră analizată" : "camere analizate"} în timp real
            </span>
          )}
        </div>
      )}

      <nav className="nav" aria-label="Setări și ajutor" {...anim(6)}>
        <button type="button" aria-expanded={settings} aria-controls="setari" onClick={() => setSettings((s) => !s)} title={collapsed ? "Setări" : undefined}>
          <Settings size={18} strokeWidth={1.75} />
          <span className="lbl">Setări</span>
          <span className="chev">{settings ? <ChevronDown size={16} strokeWidth={1.75} /> : <ChevronRight size={16} strokeWidth={1.75} />}</span>
        </button>
        <Link
          href={HELP.href}
          onClick={onNavigate}
          title={collapsed ? "Ajutor" : undefined}
          className={active === "ajutor" ? "on" : ""}
          aria-current={active === "ajutor" ? "page" : undefined}
        >
          <LifeBuoy size={18} strokeWidth={1.75} />
          <span className="lbl">Ajutor</span>
          <span className="chev">
            <ChevronRight size={16} strokeWidth={1.75} />
          </span>
        </Link>
      </nav>
    </aside>
  );
}

/* ---------- bara de sus ---------- */
function Topbar({ page, onMenu }: { page: Page; onMenu: () => void }) {
  const { connected, lastTs, now, running, shownCams } = useOrg(1000);
  const sys = useSystem().data;
  const camsOn = sys ? sys.cameras_running : running.length;
  const camsAll = sys ? sys.cameras_total : shownCams.length;
  const [sound, setSound] = usePref(PREF.sound, "0");
  const agoS = lastTs && now ? Math.max(0, Math.round(now / 1000 - lastTs)) : null;
  const agoText = agoS == null ? "" : agoS < 60 ? `${agoS} s` : `${Math.round(agoS / 60)} min`;
  const I = page.Icon;
  return (
    <header className="topbar">
      <button type="button" className="ib tb-menu" onClick={onMenu} aria-label="Deschide meniul">
        <Menu size={16} strokeWidth={1.75} />
      </button>
      <div className="tb-title" {...anim(0)}>
        <I size={18} strokeWidth={1.75} />
        <h1 style={{ font: "inherit" }}>{page.label}</h1>
        <InfoButton text={page.about} label={`ce vezi pe pagina ${page.label}`} align="left" />
      </div>
      <span className="sp" />
      <nav className="roles" aria-label="Pentru cine e pagina" {...anim(1)}>
        {ROLES.map((r) => (
          <Link key={r.id} href={r.href} className={r.id === page.role ? "on" : ""} aria-current={r.id === page.role ? "true" : undefined}>
            {r.label}
          </Link>
        ))}
      </nav>
      <div className={`live ${connected ? "" : "off"}`} role="status" {...anim(2)}>
        <span className="ldot" aria-hidden />
        {connected ? "LIVE" : "Fără conexiune"}
        {connected && agoText && <span className="t">· actualizat acum {agoText}</span>}
      </div>
      <Link className="pbtn" href="/ops/camere" {...anim(3)} title="Camerele care merg acum, din câte sunt pornite în engine">
        <Video size={16} strokeWidth={1.75} />
        {camsOn}/{camsAll}
        <span className="lbl"> camere</span>
      </Link>
      <button
        type="button"
        className="ib"
        aria-pressed={sound === "1"}
        aria-label={sound === "1" ? "Oprește sunetul la alerte" : "Pornește sunetul la alerte"}
        title={sound === "1" ? "Sunet la alertele noi: pornit" : "Sunet la alertele noi: oprit"}
        onClick={() => setSound(sound === "1" ? "0" : "1")}
        {...anim(4)}
      >
        {sound === "1" ? <Volume2 size={16} strokeWidth={1.75} /> : <VolumeX size={16} strokeWidth={1.75} />}
      </button>
    </header>
  );
}

/* ---------- cadrul ---------- */
export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const page = pageOf(pathname);
  const [collapsed, setCollapsed] = usePref(PREF.collapsed, "0");
  const [status] = usePref(PREF.status, "muted");
  const [sound] = usePref(PREF.sound, "0");
  const [menu, setMenu] = useState(false);
  const { latest } = useOrg(60_000);
  useAlertFeed(latest, sound === "1");

  // varianta culorilor de stare (din Setări): pe <html>, ca în machete
  useEffect(() => {
    if (status === "blue") document.documentElement.dataset.status = "blue";
    else delete document.documentElement.dataset.status;
    return () => void delete document.documentElement.dataset.status;
  }, [status]);

  const col = page.role === "festival" && page.id !== "alerte" && page.id !== "ajutor";
  return (
    <div className="org" data-collapsed={collapsed} data-menu={menu ? "1" : "0"}>
      <Sidebar active={page.id} collapsed={collapsed === "1"} onCollapse={() => setCollapsed(collapsed === "1" ? "0" : "1")} onNavigate={() => setMenu(false)} />
      {menu && <div className="menu-scrim" onClick={() => setMenu(false)} aria-hidden />}
      <div className="main">
        <Topbar page={page} onMenu={() => setMenu(true)} />
        <div className={`body ${col ? "" : "nocol"}`}>
          <main className="content" key={pathname}>
            {children}
          </main>
          {col && <AlertsColumn />}
        </div>
      </div>
    </div>
  );
}

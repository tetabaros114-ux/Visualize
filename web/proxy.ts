import { readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/* Cine are voie unde, când site-ul e deschis și printr-un link public (tunel spre portul 3000).

   Printr-un tunel, cererile ajung la Next de pe localhost, deci adresa conexiunii nu mai spune
   nimic. Next pune el însuși `X-Forwarded-For` (adresa conexiunii) pe orice cerere care nu îl
   are, așa că simpla lui existență nu înseamnă tunel. O cerere „vine prin tunel” dacă:
     - are antete Cloudflare (`Cf-Connecting-Ip`, `Cf-Ray`, `Cdn-Loop`), sau
     - `X-Forwarded-Proto` e https (noi servim http: în față e un proxy cu TLS), sau
     - `X-Forwarded-For` nu e exact o singură adresă locală ori din rețeaua privată (un lanț de
       adrese sau o adresă publică = pus de un proxy).

   Reguli:
     - /tools/* : doar de pe acest calculator (localhost, fără tunel): cadre neblurate și scriere
       în config/. Verificarea adevărată e în engine (`require_local` în engine/server.py), iar
       /frame și /zones nu trec deloc prin Next (vezi next.config.ts).
     - /camere și /ops/camere : nu prin tunel (paginile cu toate fluxurile camerelor și repornirea
       fiecăreia; printre ele e și camera cu oameni reali).
     - /engine/video/<cameră cu oameni reali> : nu prin tunel, cât timp TUNNEL_SHOWS_REAL_PEOPLE
       e false. Camerele cu oameni reali sunt cele cu `blur_people` în config/cameras.json. */
const TUNNEL_SHOWS_REAL_PEOPLE = false;

/** Paginile cu fluxurile tuturor camerelor: nu se deschid prin link-ul public. */
const TEAM_PAGES = ["/camere", "/ops/camere"];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const LOOPBACK = /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/i;
const PRIVATE =
  /^((::ffff:)?(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|169\.254(\.\d{1,3}){2})|fe80:.*|f[cd][0-9a-f]{2}:.*)$/i;

function hostname(host: string | null): string {
  if (!host) return "";
  return (host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0]).toLowerCase();
}

function forwardedFor(request: NextRequest): string[] {
  return (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
}

function viaTunnel(request: NextRequest): boolean {
  const h = request.headers;
  if (h.has("cf-connecting-ip") || h.has("cf-ray") || h.has("cdn-loop")) return true;
  if ((h.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase() === "https") return true;
  const from = forwardedFor(request);
  return from.length > 1 || (from.length === 1 && !LOOPBACK.test(from[0]) && !PRIVATE.test(from[0]));
}

/** Camerele cu oameni reali (au `blur_people` în config/cameras.json); null = nu se poate citi. */
function realPeopleCameras(): Set<string> | null {
  try {
    const raw = JSON.parse(readFileSync(path.join(process.cwd(), "..", "config", "cameras.json"), "utf8"));
    const list: { id?: unknown; blur_people?: unknown }[] = Array.isArray(raw) ? raw : (raw.cameras ?? []);
    return new Set(list.filter((c) => c.blur_people && c.id).map((c) => String(c.id)));
  } catch {
    return null;
  }
}

function refuse(text: string, backLink = false) {
  const headers = { "cache-control": "no-store" };
  if (!backLink) {
    return new NextResponse(text + "\n", { status: 403, headers: { ...headers, "content-type": "text/plain; charset=utf-8" } });
  }
  const html = `<!doctype html><html lang="ro"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VISUALIZE</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#1D1D1F;color:#F5F5F7;font-family:system-ui,sans-serif"><p style="max-width:28rem;padding:1.5rem;text-align:center;line-height:1.5">${text}<br><a href="/" style="color:#99E7FD">Înapoi la pagina de start</a></p></body></html>`;
  return new NextResponse(html, { status: 403, headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const tunnel = viaTunnel(request);

  if (pathname === "/tools" || pathname.startsWith("/tools/")) {
    const local =
      !tunnel && LOCAL_HOSTS.has(hostname(request.headers.get("host"))) && forwardedFor(request).every((a) => LOOPBACK.test(a));
    return local
      ? NextResponse.next()
      : refuse("Uneltele VISUALIZE merg doar de pe calculatorul pe care rulează (http://localhost:3000/tools/...).");
  }

  if (TEAM_PAGES.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return tunnel ? refuse("Pagina „Camere” e doar pentru echipă, pe calculatorul VISUALIZE.", true) : NextResponse.next();
  }

  if (tunnel && !TUNNEL_SHOWS_REAL_PEOPLE && pathname.startsWith("/engine/video/")) {
    const real = realPeopleCameras();
    const id = decodeURIComponent(pathname.slice("/engine/video/".length));
    if (real === null || real.has(id)) return refuse("Fluxul acestei camere nu se vede prin link-ul public.");
  }
  return NextResponse.next();
}

export const config = { matcher: ["/tools/:path*", "/camere/:path*", "/ops/camere/:path*", "/engine/video/:path*"] };

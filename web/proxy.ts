import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/* Paginile /tools (desenat zone, comparat blurul) lucrează cu cadre neblurate și scriu în config/:
   merg doar de pe calculatorul pe care rulează VISUALIZE, deschise cu http://localhost:3000.
   Aici e doar ușa din față: se uită la `Host` și, dacă există, la `X-Forwarded-For`, pe care un
   client făcut special le poate falsifica. Verificarea adevărată e în engine, după adresa
   conexiunii: /frame și /zones răspund cu 403 oricui nu e pe acest calculator
   (`require_local` în engine/server.py), deci fără ele pagina rămâne goală. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const LOOPBACK = /^(127(\.\d{1,3}){3}|::1|::ffff:127(\.\d{1,3}){3})$/;

function hostname(host: string | null): string {
  if (!host) return "";
  return (host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0]).toLowerCase();
}

export function proxy(request: NextRequest) {
  const from = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (LOCAL_HOSTS.has(hostname(request.headers.get("host"))) && (from === "" || LOOPBACK.test(from))) {
    return NextResponse.next();
  }
  return new NextResponse(
    "Uneltele VISUALIZE merg doar de pe calculatorul pe care rulează (http://localhost:3000/tools/...).\n",
    { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } },
  );
}

export const config = { matcher: ["/tools/:path*"] };

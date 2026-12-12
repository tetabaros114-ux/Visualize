#!/bin/bash
# Site-ul public (https://visualize-demo.netlify.app) în modul LIVE: un tunel Cloudflare spre
# engine-ul de pe acest Mac (127.0.0.1:8000). Video-ul nu trece prin tunel, doar cifrele și chenarele.
#
#   scripts/public_live.sh            pornește (sau refolosește) tunelul, pune adresa pe site, verifică
#   scripts/public_live.sh --stop     oprește tunelul: site-ul trece singur pe Înregistrare
#   scripts/public_live.sh --status   adresa tunelului și dacă răspunde
#
# Adresa *.trycloudflare.com se schimbă la fiecare pornire a tunelului; site-ul o citește din
# /live.json. Se face deploy doar dacă adresa de pe site e alta. Folderul publicat e web/out-replay
# (cel făcut de web/scripts/build-replay.sh); altul: DEPLOY_DIR=... scripts/public_live.sh
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENGINE="${ENGINE:-http://127.0.0.1:8000}"
SITE="${SITE:-https://visualize-demo.netlify.app}"
SITE_ID="${SITE_ID:-f33239d7-61ef-4a51-a543-5cbc7af2028e}"
DEPLOY_DIR="${DEPLOY_DIR:-$ROOT/web/out-replay}"
RUN="$ROOT/.live"
PY="$ROOT/engine/.venv/bin/python"
mkdir -p "$RUN"

say() { printf '%s\n' "$*"; }
fail() { printf 'LIVE EȘUAT: %s\n' "$*" >&2; exit 1; }
tunnel_pid() { [ -f "$RUN/cloudflared.pid" ] && kill -0 "$(cat "$RUN/cloudflared.pid")" 2>/dev/null && cat "$RUN/cloudflared.pid"; }
tunnel_url() { [ -f "$RUN/url" ] && cat "$RUN/url"; }
# Numele nou al tunelului se caută direct la 1.1.1.1 (nu prin DNS-ul Mac-ului: dacă îl întreabă prea
# devreme, Mac-ul ține minte minute întregi că „nu există”). TUNNEL_IP gol = DNS-ul obișnuit.
TUNNEL_IP=""
resolve_tunnel() {
  local host="${1#https://}"
  TUNNEL_IP=""
  for _ in $(seq 1 20); do
    TUNNEL_IP="$(dig +short +time=2 +tries=1 "$host" @1.1.1.1 2>/dev/null | grep -E '^[0-9.]+$' | head -1)"
    [ -n "$TUNNEL_IP" ] && return 0
    sleep 2
  done
  return 0
}
code() {   # code [opțiuni curl] URL → codul HTTP
  local args=(-s -o /dev/null -m 8 -w '%{http_code}')
  [ -n "$TUNNEL_IP" ] && [ -n "${url:-}" ] && args+=(--resolve "${url#https://}:443:$TUNNEL_IP")
  curl "${args[@]}" "$@" 2>/dev/null || true
}

stop_tunnel() {
  local pid; pid="$(tunnel_pid || true)"
  if [ -n "$pid" ]; then kill "$pid" 2>/dev/null; sleep 1; kill -9 "$pid" 2>/dev/null; fi
  rm -f "$RUN/cloudflared.pid" "$RUN/url"
}

case "${1:-}" in
  --stop)
    stop_tunnel; say "Tunel oprit. Site-ul trece pe Înregistrare."; exit 0 ;;
  --status)
    url="$(tunnel_url || true)"
    if [ -n "$(tunnel_pid || true)" ] && [ -n "$url" ]; then
      resolve_tunnel "$url"
      say "tunel: $url  (/system prin tunel: $(code -H "Origin: $SITE" "$url/system"))"
    else say "tunel: oprit"; fi
    say "pe site: $(curl -s -m 8 "$SITE/live.json" | tr -d '\n' | cut -c1-200)"; exit 0 ;;
esac

# 1. engine-ul
sys="$(curl -fsS -m 4 "$ENGINE/system" 2>/dev/null)" || fail "engine-ul nu răspunde la $ENGINE/system"
running="$(printf '%s' "$sys" | "$PY" -c 'import json,sys; d=json.load(sys.stdin); print(d["cameras_running"], d["cameras_total"], d["load_pct"])')"
set -- $running
[ "${1:-0}" -gt 0 ] || fail "engine-ul merge, dar nicio cameră nu rulează"
say "engine: $1 din $2 camere, încărcare $3%"

# 2. tunelul (refolosit dacă încă răspunde)
command -v cloudflared >/dev/null || { say "instalez cloudflared…"; brew install cloudflared || fail "cloudflared nu s-a instalat"; }
url="$(tunnel_url || true)"
[ -n "$(tunnel_pid || true)" ] && [ -n "$url" ] && resolve_tunnel "$url"
if [ -n "$(tunnel_pid || true)" ] && [ -n "$url" ] && [ "$(code -H "Origin: $SITE" "$url/system")" = "200" ]; then
  say "tunel: $url (era deja pornit)"
else
  stop_tunnel
  : > "$RUN/cloudflared.log"
  nohup cloudflared tunnel --no-autoupdate --protocol http2 --url "$ENGINE" >> "$RUN/cloudflared.log" 2>&1 &
  echo $! > "$RUN/cloudflared.pid"
  url=""
  for _ in $(seq 1 40); do
    url="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$RUN/cloudflared.log" | head -1)"
    [ -n "$url" ] && break
    tunnel_pid >/dev/null || fail "cloudflared s-a oprit (vezi $RUN/cloudflared.log)"
    sleep 1
  done
  [ -n "$url" ] || { stop_tunnel; fail "tunelul nu a primit adresă în 40 s (vezi $RUN/cloudflared.log)"; }
  echo "$url" > "$RUN/url"
  say "tunel: $url"
  for _ in $(seq 1 30); do   # legătura cu Cloudflare e gata
    grep -q 'Registered tunnel connection' "$RUN/cloudflared.log" && break
    sleep 1
  done
  resolve_tunnel "$url"
fi

# 3. verificare din exterior: citirea merge, video-ul și scrierile sunt blocate, /ws trimite cadre
ok=""
for _ in $(seq 1 30); do
  [ "$(code -H "Origin: $SITE" "$url/system")" = "200" ] && { ok=1; break; }
  sleep 2
done
[ -n "$ok" ] || { stop_tunnel; fail "engine-ul nu răspunde prin tunel ($url/system)"; }
cam="$(printf '%s' "$sys" | "$PY" -c 'import json,sys; print(json.load(sys.stdin)["cameras"][0]["id"])')"
v="$(code "$url/video/$cam")"; b="$(code -X POST -H 'content-type: application/json' -d '{"on":false}' "$url/blur")"
if [ "$v" != "403" ] || [ "$b" != "403" ]; then
  stop_tunnel
  fail "prin tunel /video dă $v și POST /blur dă $b (trebuie 403): engine-ul nu are regulile de tunel. Tunel oprit."
fi
cors="$(curl -s -m 8 ${TUNNEL_IP:+--resolve "${url#https://}:443:$TUNNEL_IP"} -D - -o /dev/null -H "Origin: $SITE" "$url/state" | tr -d '\r' | grep -i '^access-control-allow-origin:' | awk '{print $2}')"
[ "$cors" = "$SITE" ] || { stop_tunnel; fail "CORS nu e deschis pentru $SITE (am primit: ${cors:-nimic})"; }
ws="wss://${url#https://}/ws?frames=1"
frames="$("$PY" - "$ws" "$SITE" "$TUNNEL_IP" <<'PYEOF' 2>&1
import asyncio, json, sys, time
import websockets
async def main(url, origin, ip):
    n = 0
    extra = {"host": ip, "port": 443} if ip else {}   # aceeași adresă ca la verificările HTTP
    async with websockets.connect(url, additional_headers={"Origin": origin}, max_size=None, open_timeout=15,
                                  **extra) as ws:
        t0 = time.time()
        while time.time() - t0 < 4:
            try:
                ev = json.loads(await asyncio.wait_for(ws.recv(), 2))
            except asyncio.TimeoutError:
                continue
            n += ev.get("type") == "frame"
    print(n)
asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ""))
PYEOF
)"
case "$frames" in
  ''|*[!0-9]*) stop_tunnel; fail "WebSocket-ul nu merge prin tunel: $(printf '%s' "$frames" | tail -1)" ;;
esac
[ "$frames" -gt 0 ] || { stop_tunnel; fail "WebSocket-ul s-a deschis, dar nu a venit niciun cadru în 4 s"; }
say "din exterior: citire 200, /video 403, scriere 403, CORS ok, $frames mesaje frame în 4 s"

# 4. adresa pe site (deploy doar dacă s-a schimbat)
on_site="$(curl -s -m 8 "$SITE/live.json" | "$PY" -c 'import json,sys
try: print(json.load(sys.stdin).get("engine") or "")
except Exception: print("")' 2>/dev/null)"
live_json="$(printf '{ "engine": "%s", "ws": "%s", "updated": "%s" }\n' "$url" "$ws" "$(date +%Y-%m-%dT%H:%M:%S%z)")"
printf '%s' "$live_json" > "$ROOT/web/public/live.json"
if [ "$on_site" = "$url" ]; then
  say "site: adresa era deja pusă, fără deploy"
else
  [ -f "$DEPLOY_DIR/index.html" ] || fail "nu există $DEPLOY_DIR/index.html (rulează web/scripts/build-replay.sh)"
  printf '%s' "$live_json" > "$DEPLOY_DIR/live.json"
  say "site: pun adresa nouă (deploy)…"
  ( cd "$RUN" && npx --yes netlify-cli deploy --dir "$DEPLOY_DIR" --site "$SITE_ID" --prod --no-build ) > "$RUN/deploy.log" 2>&1 \
    || fail "deploy-ul a dat eroare (vezi $RUN/deploy.log)"
  ok=""
  for _ in $(seq 1 15); do
    curl -s -m 8 "$SITE/live.json" | grep -q "$url" && { ok=1; break; }
    sleep 2
  done
  [ -n "$ok" ] || fail "site-ul nu arată adresa nouă în /live.json"
  say "site: adresa e pe $SITE/live.json"
fi

# 5. Mac-ul nu adoarme cât merge tunelul
pid="$(tunnel_pid)"
pgrep -f "caffeinate -dimsu -w $pid" >/dev/null || { nohup caffeinate -dimsu -w "$pid" >/dev/null 2>&1 & }

say ""
say "LIVE OK  $SITE"
say "         engine prin tunel: $url"

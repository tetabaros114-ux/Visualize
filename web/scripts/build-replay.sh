#!/bin/bash
# Versiunea „replay” a site-ului: build static (fără engine, fără server), în web/out-replay.
#     web/scripts/build-replay.sh
# Înainte: engine/.venv/bin/python -m engine.tools.record_replay (scrie web/public/replay/).
# Construiește într-o copie de lucru (.replay-build/, lângă web/), ca serverul de dezvoltare care
# rulează în web/ să nu fie atins. Din copie lipsesc /tools, /camere și proxy.ts: nu intră în replay.
# Verificare locală:  npx serve web/out-replay -l 3100
# Publicare:          npx netlify-cli deploy --dir web/out-replay --prod
set -euo pipefail

WEB="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(dirname "$WEB")/.replay-build"
OUT="$WEB/out-replay"

if [ ! -f "$WEB/public/replay/cameras" ]; then
  echo "Lipsește web/public/replay/: rulează întâi  engine/.venv/bin/python -m engine.tools.record_replay" >&2
  exit 1
fi

mkdir -p "$WORK"
rsync -a --delete \
  --exclude node_modules --exclude .next --exclude out --exclude out-replay \
  --exclude next-env.d.ts --exclude .package-lock.copied \
  "$WEB/" "$WORK/"

# node_modules: copie (pe APFS e o clonă, fără spațiu în plus), refăcută doar când se schimbă pachetele
if ! cmp -s "$WEB/package-lock.json" "$WORK/.package-lock.copied"; then
  rm -rf "$WORK/node_modules"
  cp -cR "$WEB/node_modules" "$WORK/node_modules" 2>/dev/null || cp -R "$WEB/node_modules" "$WORK/node_modules"
  cp "$WEB/package-lock.json" "$WORK/.package-lock.copied"
fi

rm -rf "$WORK/app/tools" "$WORK/app/(screens)/camere" "$WORK/proxy.ts" "$WORK/out"
(cd "$WORK" && NEXT_PUBLIC_REPLAY=1 NEXT_TELEMETRY_DISABLED=1 npx next build)

rm -rf "$OUT"
mv "$WORK/out" "$OUT"

# Netlify: tipul fișierelor fără extensie și cât stau în cache înregistrările
cat > "$OUT/_headers" <<'HEADERS'
/replay/cameras
  Content-Type: application/json; charset=utf-8
/replay/history
  Content-Type: application/json; charset=utf-8
/replay/alerts
  Content-Type: application/json; charset=utf-8
/replay/system
  Content-Type: application/json; charset=utf-8
/replay/video/*
  Content-Type: image/jpeg
/replay/ops/capture/*
  Content-Type: image/jpeg
/replay/*
  Cache-Control: public, max-age=300
/clips/*
  Cache-Control: public, max-age=300
/live.json
  Cache-Control: no-store
HEADERS
# /camere și /tools nu există în replay: linkurile rămase spre ele duc la ecranul festivalului
cat > "$OUT/_redirects" <<'REDIRECTS'
/camere    /ops  302
/camere/*  /ops  302
/tools/*   /     302
REDIRECTS

echo
echo "Gata: $OUT ($(du -sh "$OUT" | cut -f1))"

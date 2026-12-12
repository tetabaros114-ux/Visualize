import type { NextConfig } from "next";

/* Engine-ul (FastAPI, portul 8000) rulează pe același calculator. Site-ul îi cere datele prin
   același domeniu, la /engine/..., ca aplicația să meargă și printr-un link public (tunel) spre
   portul 3000. Trec DOAR endpoint-urile publice de mai jos. /frame, /zones și /ops/capture nu
   sunt aici: rămân doar pentru acest calculator, direct pe portul engine-ului (vezi proxy.ts). */
const ENGINE = process.env.ENGINE_URL ?? "http://127.0.0.1:8000";

/* Versiunea „replay” (NEXT_PUBLIC_REPLAY=1, construită cu web/scripts/build-replay.sh): site static,
   fără engine și fără server; datele vin din public/replay/ (lib/replay.ts). Exportul static nu are
   rewrite-uri și nu merge cu Cache Components / Partial Prefetching. */
const REPLAY = process.env.NEXT_PUBLIC_REPLAY === "1";

const liveConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // link-ul public pentru juriu (Cloudflare quick tunnel): în dev, Next refuză alte domenii decât localhost
  allowedDevOrigins: ["*.trycloudflare.com"],
  async rewrites() {
    return [
      { source: "/engine/state", destination: `${ENGINE}/state` },
      { source: "/engine/cameras", destination: `${ENGINE}/cameras` },
      { source: "/engine/cameras/:id/restart", destination: `${ENGINE}/cameras/:id/restart` },
      { source: "/engine/video/:id", destination: `${ENGINE}/video/:id` },
      { source: "/engine/blur", destination: `${ENGINE}/blur` },
      { source: "/engine/ws", destination: `${ENGINE}/ws` }, // și WebSocket-ul trece prin rewrite
      // datele platformei organizatorului (design/flo_v3/DATE_ENGINE.md)
      { source: "/engine/history", destination: `${ENGINE}/history` },
      { source: "/engine/history/:id", destination: `${ENGINE}/history/:id` },
      { source: "/engine/alerts", destination: `${ENGINE}/alerts` },
      { source: "/engine/alerts/:id", destination: `${ENGINE}/alerts/:id` },
      { source: "/engine/alerts/:id/status", destination: `${ENGINE}/alerts/:id/status` },
      { source: "/engine/alerts/:id/snapshot", destination: `${ENGINE}/alerts/:id/snapshot` },
      { source: "/engine/system", destination: `${ENGINE}/system` },
    ];
  },
};

const nextConfig: NextConfig = {
  ...(REPLAY ? { output: "export" } : liveConfig),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

import type { NextConfig } from "next";

/* Engine-ul (FastAPI, portul 8000) rulează pe același calculator. Site-ul îi cere datele prin
   același domeniu, la /engine/..., ca aplicația să meargă și printr-un link public (tunel) spre
   portul 3000. Trec DOAR endpoint-urile publice de mai jos. /frame, /zones și /ops/capture nu
   sunt aici: rămân doar pentru acest calculator, direct pe portul engine-ului (vezi proxy.ts). */
const ENGINE = process.env.ENGINE_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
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
    ];
  },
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

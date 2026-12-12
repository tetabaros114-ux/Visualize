import { Suspense } from "react";
import ZoneEditor from "./ZoneEditor";

export const metadata = { title: "Zone – VISUALIZE" };

export default function ZonesPage() {
  return (
    <Suspense fallback={<p className="p-6">Se încarcă…</p>}>
      <ZoneEditor />
    </Suspense>
  );
}

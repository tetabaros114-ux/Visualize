import { Suspense } from "react";
import BlurCompare from "./BlurCompare";

/* /tools/blur?camera=<camera_id>&t=<secunda>&levels=0.002,0.0035,0.005
   Același cadru, cu 3 niveluri ale blurului ușor (capetele detectate au mereu blurul puternic). */
export default function BlurPage() {
  return (
    <Suspense fallback={<p className="p-6">Se încarcă…</p>}>
      <BlurCompare />
    </Suspense>
  );
}

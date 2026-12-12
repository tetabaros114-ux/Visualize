import Shell from "@/components/org/Shell";
import "./org.css";

/* Platforma organizatorului (/ops/...): meniul din stânga, bara de sus și coloana de alerte, după
   designul v3 al lui Flo (design/flo_v3/). Luminoasă, cu Electric Blue ca singur accent. */
export default function OrgLayout({ children }: { children: React.ReactNode }) {
  return <Shell>{children}</Shell>;
}

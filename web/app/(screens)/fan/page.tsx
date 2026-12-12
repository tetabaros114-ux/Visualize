import FanShowcase from "@/components/FanShowcase";
import RoleBar from "@/components/RoleBar";

/* Experiența fanului: widget-ul VISUALIZE (cardul + ecranul întreg) în aplicația unui festival
   inventat, într-un telefon desenat în CSS, plus integrarea. */
export default function FanPage() {
  return (
    <>
      <RoleBar current="fan" whatYouSee="Widget-ul din aplicația festivalului: cozile și cât de aglomerat e în fiecare zonă. Fanul vede doar cifre, niciodată imagini." />
      <FanShowcase />
    </>
  );
}

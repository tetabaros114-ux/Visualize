import FanEmbed from "@/components/FanEmbed";

/* Widget-ul pentru aplicația festivalului, fără meniu. Se pune într-un iframe:
   <iframe src="https://<server>/embed/fan?view=card&accent=7c5cff">  (cardul, 4.1)
   <iframe src="https://<server>/embed/fan?view=full&accent=7c5cff">  (ecranul întreg, 4.2)
   Fundalul paginii e transparent: culoarea o dă aplicația gazdă. */
export default function EmbedFanPage() {
  return (
    <main>
      <style href="vz-embed-fan" precedence="default">{`html, html body { background: transparent !important; }`}</style>
      <FanEmbed />
    </main>
  );
}

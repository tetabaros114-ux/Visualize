import FanWidget from "@/components/FanWidget";

/* Widget-ul pentru aplicația festivalului: aceleași date ca /fan, fără meniu.
   Se pune într-un <iframe src="https://<server>/embed/fan">. */
export default function EmbedFanPage() {
  return (
    <main className="mx-auto w-full max-w-md">
      <FanWidget compact />
    </main>
  );
}

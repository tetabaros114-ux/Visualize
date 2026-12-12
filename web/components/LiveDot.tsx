/** Punctul „live” din DESIGN_RULES: pulsează (crește și se stinge) cât timp vin date;
 *  gri și fix când datele sunt vechi sau lipsesc. Fără animație cu „reduce motion”. */
export default function LiveDot({ live = true, className = "" }: { live?: boolean; className?: string }) {
  return (
    <span aria-hidden className={`relative inline-flex size-2 shrink-0 ${className}`}>
      {live && <span className="absolute inset-0 rounded-full bg-good opacity-70 motion-safe:animate-ping" />}
      <span className={`relative inline-flex size-2 rounded-full ${live ? "bg-good" : "bg-info"}`} />
    </span>
  );
}

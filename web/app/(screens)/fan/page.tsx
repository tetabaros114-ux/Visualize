import RoleBar from "@/components/RoleBar";

/* Ecranul fanului, arătat cum apare în aplicația festivalului: widget-ul /embed/fan într-un
   cadru de telefon, plus codul de integrare. */
export default function FanPage() {
  return (
    <>
      <RoleBar current="fan" whatYouSee="Widget-ul pe care festivalul îl pune în aplicația lui: cozile la toalete și la mâncare și cât de aglomerat e în fiecare zonă. Fanul vede doar cifre, niciodată imagini." />
      <main className="mx-auto grid w-full max-w-6xl items-start gap-10 px-6 py-10 lg:grid-cols-[400px_1fr]">
        <div className="mx-auto w-[380px] rounded-[52px] bg-graphite p-3 shadow-2xl">
          <div className="relative h-[760px] overflow-hidden rounded-[42px] bg-polar">
            <div className="absolute left-1/2 top-2.5 z-10 h-7 w-28 -translate-x-1/2 rounded-full bg-graphite" aria-hidden />
            <div className="flex items-center justify-between bg-white px-7 pb-2 pt-12">
              <span className="text-sm font-semibold">Aplicația festivalului</span>
              <span className="text-xs text-muted">Program · Hartă · Live</span>
            </div>
            <iframe src="/embed/fan" title="Widget VISUALIZE în aplicația festivalului" className="h-[680px] w-full border-0" />
          </div>
        </div>

        <section className="flex max-w-xl flex-col gap-6 lg:pt-10">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-electric">Pentru fani</p>
            <h1 className="mt-2 text-4xl font-semibold leading-tight">
              Cât aștepți și cât de aglomerat e, direct în aplicația festivalului
            </h1>
            <p className="mt-4 text-lg text-muted">
              VISUALIZE nu e încă o aplicație de descărcat. Festivalul pune widget-ul în aplicația lui, iar cifrele vin
              live de la camere. Fanul vede doar cifre, niciodată imagini.
            </p>
          </div>
          <div className="rounded-[20px] bg-white p-5">
            <h2 className="font-semibold">Integrare într-un rând</h2>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-graphite p-4 font-mono text-sm text-polar">
              {`<iframe src="https://<server>/embed/fan"\n        width="100%" height="680"></iframe>`}
            </pre>
            <p className="mt-3 text-sm text-muted">
              Sau datele brute: <code className="font-mono">GET /state</code> și <code className="font-mono">WS /ws</code>.
              Widget-ul singur: <a className="text-electric underline" href="/embed/fan">/embed/fan</a>.
            </p>
          </div>
        </section>
      </main>
    </>
  );
}

import { CircleCheck, CircleMinus, ScanEye } from "@/components/icons";
import { CaseLive, CaseVideo } from "@/components/org/CaseParts";
import { readCases, type CaseAccuracy, type CaseEval, type CaseOutput } from "@/lib/cases";

/* Cazuri de utilizare: problemele unui festival pe care le rezolvă VISUALIZE, câte un card pe caz, cu
   video-ul adnotat, ce se întâmplă, ce scoate engine-ul, cât de precis e față de adevăr și de ce contează.
   Cifrele vin DOAR din evaluări (data/evals/, lib/cases.ts), citite pe server (în build, pe Netlify).
   Aici sunt doar textele: titlul și propoziția de rezervă pentru fiecare caz (dacă evaluarea nu are
   `summary`), rândul de valoare și pagina live. Un caz fără evaluare sau care n-a trecut-o apare
   „În lucru”, fără cifre și fără video (video-ul adnotat are cifre pe el). */

type Def = { n: number; title: string; summary: string; why: string; href: string };

const DEFS: Def[] = [
  {
    n: 1,
    title: "Toalete, coadă scurtă",
    summary: "Câțiva oameni așteaptă la toalete, iar coada avansează repede.",
    why: "Fanii aleg coada cea mai scurtă; organizatorul trimite personal unde trebuie.",
    href: "/ops/toalete",
  },
  {
    n: 2,
    title: "Toalete, coadă lungă",
    summary: "Coada la toalete e lungă, iar unii pleacă înainte să le vină rândul.",
    why: "Câți pleacă fără să fie serviți: cerere pierdută, măsurată. La mâncare și băutură, vânzări pierdute.",
    href: "/ops/toalete",
  },
  {
    n: 3,
    title: "Stand de sponsor",
    summary: "Oamenii trec prin fața standului; unii se opresc, câțiva intră.",
    why: "Trec → se opresc → intră: raportul pe care organizatorul îl vinde sponsorului.",
    href: "/sponsor",
  },
  {
    n: 4,
    title: "Zonă interzisă",
    summary: "Oameni intră în zona din spatele scenei, iar alții stau chiar lângă linie.",
    why: "Alertă doar la intrări reale; cine stă lângă linie nu declanșează nimic.",
    href: "/ops/alerte",
  },
  {
    n: 5,
    title: "Căderi",
    summary: "Un om cade în piață și rămâne întins pe jos.",
    why: "Alertă în câteva secunde, cu prioritate când nimeni nu ajută încă.",
    href: "/ops/alerte",
  },
  {
    n: 6,
    title: "Oameni care stau jos",
    summary: "Publicul stă pe jos, așezat sau întins, fără să fi căzut cineva.",
    why: "Zero alarme false când publicul stă pe jos.",
    href: "/ops/alerte",
  },
  {
    n: 7,
    title: "Val în mulțime",
    summary: "Mulțimea din fața scenei se strânge și pornește un val.",
    why: "Densitatea pe zone și valul detectat înainte de strivire. Cazul Astroworld.",
    href: "/ops/multime",
  },
  {
    n: 8,
    title: "Pe imagini reale",
    summary: "O coadă reală la un local, filmată cu acord, și mulțimea dintr-o intersecție aglomerată.",
    why: "Aceleași cifre pe imagini reale; unde camera nu vede pe toată lumea, spunem „cel puțin”.",
    href: "/ops/multime",
  },
];

/** Pagina live potrivită camerei (unde se vede cifra acum). */
function liveHref(cameraId: string | null, fallback: string) {
  if (!cameraId) return null;
  if (cameraId.startsWith("cam_queue")) return "/ops/toalete";
  if (cameraId.startsWith("cam_booth")) return "/sponsor";
  if (cameraId.startsWith("cam_crowd") || cameraId.startsWith("cam_surge")) return "/ops/multime";
  if (cameraId.startsWith("cam_restricted") || cameraId.startsWith("cam_fall")) return "/ops/alerte";
  return fallback;
}

const fmt = (v: number) => v.toLocaleString("ro-RO", { maximumFractionDigits: 2 });

/** O măsurătoare, nu o numărătoare: eticheta are unitatea în paranteză („direcția valului (grade)”,
 *  „timp mediu (s)”, „timp la sol (s, în medie)”). */
const MEASURE = /\((?:grade|s|min|m\/s|%)[,)]/;

/** Engine față de adevăr: „4 din 4 intrări prinse” la numărători; altfel (engine-ul vede mai mult decât
 *  adevărul, valori cu zecimale sau o măsurătoare, ca un unghi) „oameni în zonă (maxim): 4 față de 3”. */
function accText(a: CaseAccuracy) {
  if (a.engine != null && a.truth != null) {
    const count = Number.isInteger(a.engine) && Number.isInteger(a.truth) && a.engine <= a.truth && !MEASURE.test(a.label);
    return count ? `${fmt(a.engine)} din ${fmt(a.truth)} ${a.label}` : `${a.label}: ${fmt(a.engine)} față de ${fmt(a.truth)}`;
  }
  return `${fmt(a.value!)} ${a.label}`;
}

function Outputs({ items }: { items: CaseOutput[] }) {
  return (
    <ul className="cz-outs">
      {items.slice(0, 4).map((o) => (
        <li key={o.label}>
          <span className={typeof o.value === "string" ? "cz-ov txt" : "cz-ov"}>
            {o.at_least && (
              <span className="ge" title="cel puțin">
                ≥
              </span>
            )}
            {typeof o.value === "number" ? fmt(o.value) : o.value}
            {o.unit && <span className="unit">{o.unit}</span>}
          </span>
          <span className="cz-ol">{o.label}</span>
        </li>
      ))}
    </ul>
  );
}

function CaseCard({ def, ev, k }: { def: Def; ev: CaseEval | null; k: number }) {
  const working = !ev || !ev.passed;
  const title = ev?.title ?? def.title;
  const off = (ev?.features ?? []).filter((f) => !f.active);
  const style = { animationDelay: `${Math.min(k, 8) * 55}ms` };
  return (
    <article className={`card cz ${working ? "wip" : ""}`} id={`caz-${ev?.id ?? def.n}`} aria-labelledby={`caz-${ev?.id ?? def.n}-t`} style={style}>
      <div className={!working && ev?.video && (ev.parts.length > 1 || ev.credits.length) ? "cz-media has-cap" : "cz-media"}>
        {!working && ev?.video ? (
          <CaseVideo src={ev.video} poster={ev.poster} label={title} parts={ev.parts} credits={ev.credits} />
        ) : (
          <div className="cz-ph">
            <ScanEye size={24} strokeWidth={1.5} aria-hidden />
            <span>{working ? "În lucru" : "Video în pregătire"}</span>
          </div>
        )}
      </div>
      <div className="cz-body">
        <header className="cz-h">
          <span className="cz-n" aria-hidden>
            {def.n}
          </span>
          <h3 id={`caz-${ev?.id ?? def.n}-t`}>{title}</h3>
          {working && <span className="cz-wip">În lucru</span>}
        </header>
        <dl className="cz-dl">
          <div>
            <dt>Ce se întâmplă</dt>
            <dd>{ev?.summary ?? def.summary}</dd>
          </div>
          {!working && ev.outputs.length > 0 && (
            <div>
              <dt>Ce scoate VISUALIZE</dt>
              <dd>
                <Outputs items={ev.outputs} />
              </dd>
            </div>
          )}
          {!working && ev.accuracy.length > 0 && (
            <div>
              <dt>Cât de precis</dt>
              <dd>
                {/* bifă verde doar unde engine-ul dă exact cât adevărul */}
                <ul className="cz-acc">
                  {ev.accuracy.map((a) => {
                    const exact = a.engine != null && a.engine === a.truth;
                    const off = a.engine != null && a.truth != null && a.engine !== a.truth;
                    return (
                      <li key={a.label} className={exact ? "ok" : off ? "off" : ""}>
                        {exact ? <CircleCheck size={16} strokeWidth={1.75} aria-label="exact" /> : off ? <CircleMinus size={16} strokeWidth={1.75} aria-label="diferență" /> : <i aria-hidden />}
                        {accText(a)}
                      </li>
                    );
                  })}
                </ul>
              </dd>
            </div>
          )}
          {off.length > 0 && (
            <div>
              <dt>În lucru</dt>
              <dd className="cz-feats">
                {off.map((f) => (
                  <span key={f.id} className="cz-wip">
                    {f.label}
                  </span>
                ))}
              </dd>
            </div>
          )}
          {!working && ev.note && (
            <div className="cz-note">
              <dt>Limită cunoscută</dt>
              <dd>{ev.note}</dd>
            </div>
          )}
          <div className="cz-why">
            <dt>De ce contează</dt>
            <dd>{def.why}</dd>
          </div>
        </dl>
        {!working && (
          <div className="cz-act">
            <CaseLive cameraId={ev.camera_id} href={liveHref(ev.camera_id, def.href)} />
          </div>
        )}
      </div>
    </article>
  );
}

export default function CasesPage() {
  const { generatedAt, cases } = readCases();
  // fiecare caz din listă (în ordinea lui); un caz cu mai multe scenarii (8: imagini reale) are câte un card
  const cards = DEFS.flatMap((def): { def: Def; ev: CaseEval | null }[] => {
    const evs = cases.filter((c) => c.case === def.n);
    return evs.length ? evs.map((ev) => ({ def, ev })) : [{ def, ev: null }];
  });
  const evaluated = cases.filter((c) => c.case >= 1 && c.case <= DEFS.length);
  const passed = evaluated.filter((c) => c.passed).length;
  const when = generatedAt
    ? new Date(generatedAt * 1000).toLocaleString("ro-RO", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" })
    : null;

  return (
    <>
      <section className="cz-hero" aria-labelledby="cazuri-titlu">
        <h2 id="cazuri-titlu">Același engine, aceleași camere, șapte probleme ale unui festival</h2>
        <p>
          {evaluated.length > 0 ? (
            <>
              {passed} din {evaluated.length} {evaluated.length === 1 ? "clip a trecut" : "clipuri au trecut"} evaluarea: cifrele engine-ului, comparate cu ce
              s-a întâmplat de fapt în clip
              {when && (
                <>
                  <span className="dotsep">·</span>evaluare din {when}
                </>
              )}
            </>
          ) : (
            "Cifrele apar aici după evaluarea fiecărui clip."
          )}
        </p>
      </section>
      <div className="cz-list">
        {cards.map(({ def, ev }, k) => (
          <CaseCard key={ev?.id ?? `caz-${def.n}`} def={def} ev={ev} k={k} />
        ))}
      </div>
      <p className="card cz-pay">Cine plătește: organizatorul (licență), sponsorii (raport). Pentru fani e gratuit.</p>
    </>
  );
}

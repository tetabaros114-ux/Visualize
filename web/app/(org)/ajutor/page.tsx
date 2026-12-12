import Link from "next/link";
import { ArrowRight, Cctv, ChevronRight, EyeOff, RotateCcw, ScanEye, ShieldCheck, Activity, Users, VideoOff } from "@/components/icons";
import { Dot } from "@/components/org/bits";
import { ORG_PAGES, type Role } from "@/components/org/pages";

/* Ajutor: pagina care explică platforma cuiva care o vede prima dată (juriu, echipa festivalului,
   un sponsor). Ce e VISUALIZE, cum ajunge de la cameră la cifre, unde găsește fiecare lucru (din
   aceeași listă ca meniul), cum se citesc cifrele, confidențialitatea și ce e demo-ul. Text static,
   în cardurile din designul v3 al lui Flo. */

/* intrarea în pagină, ca peste tot în platformă (org.css: [data-anim]) */
const anim = (i: number) => ({ "data-anim": "", style: { "--dl": `${i * 55}ms` } as React.CSSProperties });

const FOR: Record<Role, string> = { festival: "Echipa festivalului", sponsor: "Sponsorul", fan: "Fanii" };

const STEPS = [
  { Icon: Cctv, t: "Camerele festivalului", d: "Fluxurile video ajung la VISUALIZE. În demo sunt clipuri înregistrate, rulate la viteză reală." },
  { Icon: ScanEye, t: "Oameni, nu fețe", d: "Modelul (YOLO) găsește oamenii din fiecare cadru. Fără recunoaștere facială, fără identificare." },
  { Icon: Users, t: "Reguli pe zone", d: "Pe fiecare cameră sunt desenate zone: coada, fața standului, locul din fața scenei. Regulile numără cine e în ele și cât stă." },
  { Icon: Activity, t: "Cifre live", d: "Festivalul vede aglomerația, cozile și alertele; sponsorul, raportul standului; fanul, cât așteaptă." },
];

const PRIVACY = [
  { Icon: EyeOff, t: "Fără recunoaștere facială", d: "Sistemul vede siluete de oameni, nu cine sunt." },
  { Icon: VideoOff, t: "Fără video salvat", d: "Cadrele se procesează și se pierd. Capturile alertelor stau doar în memorie și se văd doar aici." },
  { Icon: ShieldCheck, t: "Doar cifre în afară", d: "Fanii și sponsorii primesc numai cifre agregate, niciodată imagini." },
];

function Card({ title, i, children, className = "" }: { title: string; i: number; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card flex flex-col gap-4 p-6 ${className}`} aria-label={title} {...anim(i)}>
      <h2 className="flex h-8 items-center text-14 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Un rând din „Cum citești cifrele”: exemplul (cum arată pe ecran) și ce înseamnă. */
function Read({ ex, children }: { ex: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 border-t border-o-line py-4 first:border-t-0 first:pt-0 last:pb-0 sm:grid-cols-[208px_minmax(0,1fr)] sm:gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] font-semibold text-graphite">{ex}</div>
      <p className="text-[13px] text-o-text-2">{children}</p>
    </div>
  );
}

const Lv = ({ tone, children }: { tone: "green" | "yellow" | "red"; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap">
    <Dot tone={tone} />
    {children}
  </span>
);

export default function HelpPage() {
  return (
    <>
      <section className="card flex flex-col gap-4 p-6" aria-labelledby="pe-scurt" {...anim(0)}>
        <h2 id="pe-scurt" className="flex h-8 items-center text-14 font-semibold">
          VISUALIZE pe scurt
        </h2>
        <p className="max-w-[760px] text-pretty text-20 leading-[1.45] tracking-[-0.01em]">
          VISUALIZE transformă camerele unui festival în <b className="font-semibold">cifre live</b>: cât se așteaptă la cozi, cât de
          aglomerat e în fața scenei și câți oameni se opresc la standuri. Aceleași camere servesc trei publicuri:{" "}
          <span className="text-o-text-2">echipa festivalului, sponsorii și fanii.</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/ops" className="btn btn-p">
            Deschide platforma festivalului <ArrowRight size={16} strokeWidth={1.75} />
          </Link>
          <Link href="/sponsor" className="btn">
            Raportul sponsorului
          </Link>
          <Link href="/fan" className="btn">
            Aplicația fanilor
          </Link>
        </div>
      </section>

      <Card title="Cum funcționează" i={1}>
        <ol className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map(({ Icon, t, d }, k) => (
            <li key={t} className="relative flex flex-col gap-2 rounded-xl bg-polar p-4">
              <span className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-full border border-o-line bg-white text-graphite">
                  <Icon size={15} strokeWidth={2} />
                </span>
                <span className="text-12 font-medium text-o-text-3">Pasul {k + 1}</span>
              </span>
              <b className="mt-2 text-14 font-semibold">{t}</b>
              <span className="text-[13px] text-o-text-2">{d}</span>
            </li>
          ))}
        </ol>
      </Card>

      <Card title="Unde găsești fiecare lucru" i={2}>
        <div className="tbl-w">
          <table className="tbl hp-tbl">
            <colgroup>
              <col style={{ width: 216 }} />
              <col style={{ width: 168 }} />
              <col />
              <col style={{ width: 40 }} />
            </colgroup>
            <thead>
              <tr>
                <th>Pagina</th>
                <th>Pentru cine</th>
                <th>Ce vezi acolo</th>
                <th aria-label="Deschide" />
              </tr>
            </thead>
            <tbody>
              {ORG_PAGES.map(({ id, href, label, Icon, role, about }) => (
                <tr key={id} className="hp-row">
                  <td>
                    <Link href={href} className="inline-flex items-center gap-4 font-semibold text-graphite">
                      <Icon size={18} strokeWidth={1.75} className="text-o-text-3" />
                      {label}
                    </Link>
                  </td>
                  <td className="t2">{FOR[role]}</td>
                  <td className="t2 hp-about">{about}</td>
                  <td>
                    <Link href={href} aria-label={`Deschide ${label}`} className="grid size-8 place-items-center rounded-lg text-o-text-3 hover:bg-polar hover:text-graphite">
                      <ChevronRight size={16} strokeWidth={1.75} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-12 text-o-text-3">
          În bara de sus, controlul <b className="font-semibold text-o-text-2">Fan · Festival · Sponsor</b> duce direct la pagina fiecăruia, iar
          „ⓘ” de lângă titlul fiecărei pagini spune pe scurt ce vezi acolo.
        </p>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Cum citești cifrele" i={3}>
          <div>
            <Read
              ex={
                <span className="inline-flex items-baseline gap-1">
                  <span className="text-16 font-medium text-o-text-3">≥</span>
                  <span className="text-20 tracking-[-0.02em]">0,21</span>
                  <span className="text-12 font-medium text-o-text-2">oameni/m²</span>
                </span>
              }
            >
              <b className="font-semibold text-graphite">Cel puțin.</b> Oamenii care se acoperă unii pe alții nu se văd, așa că numărul real poate fi
              mai mare. La mulțime și la cozile dense cifrele sunt minime.
            </Read>
            <Read
              ex={
                <>
                  <Lv tone="green">Liber</Lv>
                  <Lv tone="yellow">Aglomerat</Lv>
                  <Lv tone="red">Foarte aglomerat</Lv>
                </>
              }
            >
              Densitatea dintr-o zonă: sub 4 oameni pe m² e liber; între 4 și 6 e prea aglomerat; peste 6 e risc (pragurile folosite în siguranța
              mulțimilor; se pot schimba pe fiecare zonă).
            </Read>
            <Read
              ex={
                <>
                  <Lv tone="green">Rapid</Lv>
                  <Lv tone="yellow">Moderat</Lv>
                  <Lv tone="red">Lung</Lv>
                </>
              }
            >
              Așteptarea la o coadă: până la 5 minute, până la 10, peste 10.
            </Read>
            <Read
              ex={
                <span className="inline-flex items-baseline gap-1">
                  <span className="text-20 tracking-[-0.02em]">5</span>
                  <span className="text-12 font-medium text-o-text-2">min</span>
                </span>
              }
            >
              Timpul de așteptare = oamenii de la coadă ÷ câți ies pe minut. „Estimat” înseamnă că ritmul nu e măsurat încă și folosim unul
              obișnuit. La food court ieșirile nu se pot număra sigur din cameră: acolo timpul e estimativ, din ritmul numărat de mână (1,8
              comenzi pe minut), și e „cel puțin”, ca oamenii de la coadă.
            </Read>
            <Read ex={<span>Trecători → Opriri → Intrări</span>}>
              Pâlnia standului: oprire = cel puțin 4 secunde în fața standului, aproape pe loc; intrare = cel puțin 2 secunde în stand.
            </Read>
            <Read ex={<span>Nouă → Văzut → Echipă trimisă → Rezolvat</span>}>
              Starea unei alerte. O schimbă oricine din echipă, din detaliul alertei; „Alarmă falsă” o închide.
            </Read>
            <Read
              ex={
                <span className="inline-flex items-center gap-2">
                  <Dot tone="red" />
                  <Dot tone="yellow" />
                  <Dot tone="green" /> punctul de stare
                </span>
              }
            >
              Culoarea apare doar în punctul (sau cercul) de stare, iar lângă el scrie mereu cuvântul. În Setări există și varianta doar cu
              albastru.
            </Read>
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="Confidențialitate" i={4}>
            <ul className="flex flex-col gap-4">
              {PRIVACY.map(({ Icon, t, d }) => (
                <li key={t} className="flex items-start gap-4">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border border-o-line bg-polar text-graphite">
                    <Icon size={15} strokeWidth={2} />
                  </span>
                  <span className="flex flex-col gap-1">
                    <b className="text-14 font-semibold">{t}</b>
                    <span className="text-[13px] text-o-text-2">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-12 text-o-text-3">„Blur” (pe pagina Camere și în Setări) ascunde fețele oamenilor reali pe toate ecranele.</p>
          </Card>
          <Card title="Despre demo" i={5}>
            <p className="text-[13px] text-o-text-2">
              Toate camerele sunt clipuri înregistrate (sintetice, filmări ale echipei cu acordul oamenilor și clipuri publice cu licență),
              rulate în buclă la viteză reală și procesate în timp real, ca niște camere live.
            </p>
            <p className="flex items-start gap-2 text-[13px] text-o-text-2">
              <RotateCcw size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-o-text-3" />
              <span>
                <b className="font-semibold text-graphite">Setări → Repornește demo-ul</b>: clipurile o iau de la început, iar totalurile (plecări,
                pâlnia standului) pornesc de la zero.
              </span>
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

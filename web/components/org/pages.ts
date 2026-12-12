/* Paginile site-ului, într-un singur loc: meniul din stânga, titlul din bara de sus (cu „ⓘ”), rolul
   (Fan / Festival / Sponsor) și pagina Ajutor le iau de aici. Fără "use client": le poate citi și o
   componentă de server. */
import { Bell, LayoutDashboard, LifeBuoy, ScanEye, Smartphone, Store, Toilet, Users, Video, type Icon } from "@/components/icons";

export type PageId = "acasa" | "alerte" | "multime" | "toalete" | "standuri" | "fani" | "camere" | "cazuri" | "ajutor";
export type Role = "fan" | "festival" | "sponsor";
/** `why`: rândul „de ce contează”, sub titlul din bara de sus (text secundar). */
export type Page = { id: PageId; href: string; label: string; Icon: Icon; role: Role; about: string; why?: string };

export const ORG_PAGES: Page[] = [
  {
    id: "acasa",
    href: "/ops",
    label: "Acasă",
    Icon: LayoutDashboard,
    role: "festival",
    about: "Tot festivalul pe scurt: alertele active, zona cea mai aglomerată, coada cea mai lungă și densitatea din ultima jumătate de oră.",
    why: "Tot festivalul pe un ecran: ce e periculos, unde se stă la coadă, ce merge bine.",
  },
  {
    id: "alerte",
    href: "/ops/alerte",
    label: "Alerte",
    Icon: Bell,
    role: "festival",
    about: "Ce a semnalat sistemul azi: căderi, intrări în zone interzise, densitate periculoasă. Deschide o alertă ca s-o marchezi: Văzut, Echipă trimisă, Rezolvat sau Alarmă falsă.",
    why: "Fiecare alertă are un responsabil și o oră de rezolvare: dovada că ați reacționat.",
  },
  {
    id: "multime",
    href: "/ops/multime",
    label: "Mulțime",
    Icon: Users,
    role: "festival",
    about: "Densitatea din fiecare zonă urmărită, în oameni pe m², cu pragurile 4 (aglomerat) și 6 (foarte aglomerat). Cifrele sunt minime: în mulțime unii oameni nu se văd.",
    why: "Densitatea pe m², comparată cu pragurile de siguranță, înainte să devină periculos.",
  },
  {
    id: "toalete",
    href: "/ops/toalete",
    label: "Toalete",
    Icon: Toilet,
    role: "festival",
    about: "Câți oameni sunt la fiecare coadă, cât se așteaptă și cât de repede avansează coada.",
    why: "Trimiteți personal unde crește coada. Fanii văd unde se așteaptă mai puțin.",
  },
  {
    id: "standuri",
    href: "/sponsor",
    label: "Standuri",
    Icon: Store,
    role: "sponsor",
    about: "Raportul pe care festivalul îl dă sponsorului: câți au trecut pe lângă stand, câți s-au oprit, câți au intrat și cât au stat. Doar cifre agregate, fără imagini.",
  },
  {
    id: "fani",
    href: "/fan",
    label: "Aplicația fanilor",
    Icon: Smartphone,
    role: "fan",
    about: "Ce vede fanul: widget-ul VISUALIZE în aplicația festivalului, cu cozile și cât de aglomerat e. Doar cifre, niciodată imagini.",
  },
  {
    id: "camere",
    href: "/ops/camere",
    label: "Camere",
    Icon: Video,
    role: "festival",
    about: "Imaginea fiecărei camere, cu oamenii detectați și zonele desenate de sistem. „Blur” ascunde fețele oamenilor reali pe toate ecranele.",
    why: "Camerele pe care le aveți deja. Fără hardware nou, fără recunoaștere facială.",
  },
  {
    id: "cazuri",
    href: "/cazuri",
    label: "Cazuri de utilizare",
    Icon: ScanEye,
    role: "festival",
    about: "Problemele unui festival pe care le rezolvă VISUALIZE, fiecare pe un clip evaluat: video-ul adnotat, cifrele scoase de engine și cât de precise sunt față de ce s-a întâmplat de fapt.",
  },
];
export const HELP: Page = {
  id: "ajutor",
  href: "/ajutor",
  label: "Ajutor",
  Icon: LifeBuoy,
  role: "festival",
  about: "Cum funcționează VISUALIZE, ce înseamnă fiecare cifră și unde găsești fiecare lucru.",
};

export const ROLES: { id: Role; label: string; href: string }[] = [
  { id: "fan", label: "Fan", href: "/fan" },
  { id: "festival", label: "Festival", href: "/ops" },
  { id: "sponsor", label: "Sponsor", href: "/sponsor" },
];


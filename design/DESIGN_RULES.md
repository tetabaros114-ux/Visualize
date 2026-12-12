# Reguli de design VISUALIZE (după AtestatApp)

**Sursa:** site-ul live atestatapp.ro (tot al nostru), citit pe 12 dec 2026 în Chrome, pe laptop (1440 × 900) și pe telefon (390 × 844).

**Ce e aici:**
- Doar regulile, scrise în cuvinte și cifre.
- Din AtestatApp nu s-a copiat nimic: nici cod, nici componente, nici fișiere (regulamentul HACKSTAGE interzice codul scris dinainte).
- Culorile, fontul și logo-ul **nu** vin de acolo. Rămân ale VISUALIZE: tokenii din `web/app/globals.css`, Outfit, `web/public/brand/` (vezi secțiunea 8).

## 1. Grila și spațierile
- **Containerul.** Un singur container centrat, de cel mult 1152 px, cu 20 px pe margini pe telefon și 32 px de la 768 px în sus.
- **Lățimea textului.** Textul lung e mai îngust decât containerul: paragraful de sub titlu are cel mult ~670 px, introducerea unei secțiuni ~580 px, o listă de întrebări ~770 px.
- **Ritmul.** Totul se măsoară în pași de 4 px. Distanțele folosite sunt 4, 8, 12, 16, 24, 32, 40, 48, 64 și 80 px.
- **Secțiunile.**
  - O secțiune obișnuită are 48 px sus și jos pe telefon, 64 px pe laptop.
  - Secțiunile „de flux” (pașii) au 32 / 48 px.
  - Prima secțiune ocupă tot ecranul și are 80 px sus, ca să nu intre sub meniu.
- **Titlurile de secțiune** sunt centrate, cu 32–40 px până la conținut.
- **Distanțe mici:** 12 px între butoane alăturate, 16–24 px între carduri.
- **Meniul.** Meniul e o pastilă care plutește sus, centrată, la 12 px de marginea ecranului. Înăuntru stau logo-ul, 4–5 linkuri mici (14 px) și butonul principal în versiunea mică, în dreapta.
- **Fundalul primei secțiuni** e o rețea fină de linii, abia vizibilă, plus o lumină difuză în culoarea de accent, care se stinge spre margini. Restul paginii are fundal plin.

## 2. Scara de mărimi a textului
Titlurile sunt foarte groase și strânse. Textul e neutru, cu litere puțin apropiate (−0,011 em).

| Rol | Laptop | Telefon | Greutate | Spațiere |
|---|---|---|---|---|
| Titlul paginii (h1) | 96 px, rând 1,02 | 48 px | 800 | −0,02 em |
| Titlul din chemarea finală | 72 px, rând 1,05 | 36 px | 800 | −0,02 em |
| Titlul de secțiune (h2) | 48 px, rând 1 | 30 px, rând 1,2 | 800 | −0,02 em |
| Subtitlu (h3) | 36 px, rând 40 px | 24 px, rând 32 px | 800 | −0,025 em |
| Paragraful de sub h1 | 20 px, rând 1,6 | 18 px | 400 | |
| Paragraf de secțiune | 18 px, rând 1,6 | 16 px | 400 | |
| Text și butoane | 16 px, rând 1,5 | 16 px | 400 / 600 | |
| Text mic (citate, chip-uri) | 13–15 px | la fel | 400–500 | |
| Etichete, note | 11–12 px | la fel | 400–600 | |

- **Titlu în două culori.** Titlul are două bucăți: prima neutră, a doua în culoarea de accent (de exemplu „Trei pași, *fără bătăi de cap.*”).
- **Trei nuanțe de text:**
  - principal: aproape alb pe închis;
  - atenuat: gri mediu, pentru paragrafe;
  - slab: gri închis, doar pentru etichete și note.
- **Eticheta de deasupra unui titlu** e mică (11–14 px) și semibold. În varianta „live” e cu majuscule, are spațiere largă și un punct luminos în față.

## 3. Cardurile
- **Raze de colț:**
  - 8 px: elemente mici;
  - 12 px: câmpuri, blocuri de cod, rândurile de întrebări;
  - 16 px: cardul obișnuit;
  - 20 px: cardurile „de sticlă”;
  - 28 px: obiecte mari, ca machetele;
  - 999 px: pastile (butoane, chip-uri).
- **Cardul obișnuit.**
  - Suprafața e puțin mai deschisă decât fundalul, cu o bordură de 1 px albă la ~8%.
  - **Pe fundal închis n-are umbră**: adâncimea vine din suprafață, nu din umbră.
  - Interiorul are 24 px; cardul principal al paginii are 32–40 px.
- **Cardul de sticlă** (recenzii, pastila cu dovezi de sus):
  - fundal semi-transparent, cu o lumină slabă în colțul din stânga-sus;
  - bordură de 1 px albă la ~9%;
  - o linie de lumină de 1 px pe marginea de sus;
  - o umbră lungă și moale dedesubt.
- **Cardul evidențiat** (unul singur pe pagină) primește o aură difuză (~24 px) în culoarea de accent, la ~10%.
- **Cardurile care se pot apăsa, la hover:**
  - bordura se întărește (~16%), cardul urcă 3 px și apare o umbră medie plus un inel de 1 px în accent, în 250 ms;
  - „Lanterna”: o lumină rotundă în accent urmărește cursorul în card, iar bordura se aprinde lângă cursor;
  - pe ecranele tactile efectele de hover sunt oprite.
- **Pe telefon** cardurile ocupă toată lățimea containerului. Cardurile din benzile orizontale au lățime fixă: ~290 px pe telefon, ~350 px pe laptop.

## 4. Butoanele și stările lor
- **Forma.** Toate butoanele sunt pastile: text de 16 px semibold, 14 px sus-jos și 24 px în lateral (~54 px înălțime), cu săgeata după text, la 8 px.
- **Tipurile:**
  - **Principal:** plin, în culoarea textului (deschis pe fundal închis), cu textul în culoarea fundalului, o linie de lumină de 1 px sus și o umbră mică. **Unul singur pe ecran.**
  - **Secundar:** aproape transparent (alb la ~4%), cu bordură de 1 px (~8%) și blur în spate.
  - **Fără fundal:** doar text, pentru acțiuni minore.
  - **Butonul din meniu:** versiunea mică a principalului (30–32 px înălțime, 12–13 px text).
- **Stările:**
  - **Hover:** butonul urcă 1 px, umbra crește, iar săgeata se mută 3 px la dreapta (300 ms). La butonul din meniu apare și un inel de 4 px în accent, estompat. La secundar se întăresc fundalul (~8%) și bordura (~16%).
  - **Apăsat:** coboară la loc și se micșorează la 98% (97% în meniu), cu o tranziție mai rapidă (100 ms).
  - **Dezactivat:** opacitate 50%, fără mișcare, cu cursorul „interzis”.
  - **Focus pe câmpuri:** bordura în accent și un inel estompat de 4 px.
- **Tranzițiile** durează 180 ms, cu o curbă care pornește repede și se oprește lin (ease-out „quint”); 150 ms la câmpuri.
- **Pe telefon** butoanele importante se întind pe toată lățimea, unul sub altul, la 12 px.
- **Chip-uri și filtre:** pastile mici (13 px text, 8 × 14 px), transparente, cu bordură. La hover iau culoarea de accent și urcă 1 px.

## 5. Cum sunt puse cifrele importante
- **Cifra principală stă singură pe rând:**
  - 60 px, bold (700), litere strânse (−0,025 em);
  - unitatea e lângă ea, de ~3 ori mai mică și atenuată („125 RON”);
  - sub cifră vine lista cu ce înseamnă (cu bife), apoi butonul, apoi o notă mică (12 px, atenuată).
- **Cifrele din fraze** sunt îngroșate în interiorul unei propoziții atenuate („**5,0** din 20 recenzii · Peste **100** de atestate”), într-o pastilă de sticlă deasupra titlului.
- **Pașii** sunt numerotați în cercuri de 40 px (01, 02, 03), legate printr-o linie verticală subțire. Pasul activ e plin, în accent, cu un inel estompat. Pasul terminat are un fond de accent slab.

## 6. Animațiile
- **La intrare:**
  - literele titlului urcă din jos una după alta, la 25 ms distanță;
  - un paragraf mare se „aprinde” cuvânt cu cuvânt pe măsură ce derulezi.
- **Micro-interacțiunile** sunt scurte (100–300 ms), cu viteză mare la început și oprire lină. Se mișcă doar `transform`, `opacity`, umbra și culorile.
- **Mișcarea de fundal e lentă:**
  - aura din fundal se deplasează încet;
  - punctul „live” pulsează (crește și se stinge);
  - aura cardului evidențiat „respiră” la 3 s.
- **Benzile care se derulează singure** (recenziile) fac o tură în ~40 s, pe două rânduri în sensuri opuse, cu marginile estompate. Se opresc la hover și la focus.
- **Cu „reduce motion”:** plutirea, aura și deriva se opresc, iar benzile merg de două ori mai încet.

## 7. Cum arată pe telefon (390 px)
- **Containerul:** 20 px pe margini. Titlurile sunt cam la jumătate (h1 48 px, h2 30 px), iar paragrafele cu 2 px mai mici.
- **Meniul:** doar logo-ul și butonul mic. Linkurile dispar.
- **Grilele:** cele cu 2–3 coloane devin o coloană. Pașii devin o coloană, cu cercul numeric în stânga și textul lângă el.
- **Butoanele principale** se întind pe toată lățimea, unul sub altul.
- **Benzile orizontale** rămân, cu carduri de ~290 px.
- **Prima secțiune** e cât ecranul (unitatea `svh`, ca bara browserului să nu taie din ea), cu o săgeată de derulare jos.
- **Atingere:** fără efecte de hover; zonele de atins au cel puțin 44 px.

## 8. Cum le aplicăm pe identitatea VISUALIZE
- **Culorile** sunt tokenii lui Flo:
  - **Graphite:** fundalul închis.
  - **Polar White:** fundalul luminos, cu carduri albe.
  - **Electric Blue:** accentul pentru umpleri, aure și inele.
  - **Arctic Blue:** textul de accent pe graphite, pentru contrast.
  - **Glacier Blue:** fondurile de accent slabe pe luminos.
  - **Suprafețele pe graphite:** alb la 4–8% peste graphite, cu borduri albe la 8–16%.
- **Stările:**
  - mint `#39D5A2` = liber / ok;
  - galben `#F5D46A` = aglomerat / atenție;
  - coral `#FF6174` = foarte aglomerat / critic;
  - gri `#8E8E93` = fără date / cameră oprită;
  - mereu cu iconiță și cuvânt (`LevelPill`). Pe deschis, textul colorat folosește variantele `*-ink`.
- **Fontul** e doar Outfit: titluri 700–800, text 400, butoane 600, cifre 600–700 cu `tabular-nums`.
- **Logo-ul:**
  - pe închis `logo-color-white.svg`, pe deschis `logo-color-black.svg`;
  - iconul `icon-color.svg` / `icon-white.svg` doar unde e puțin loc.
- **Butonul principal:**
  - pe graphite: Polar White cu text graphite;
  - pe luminos: Graphite cu text alb;
  - Electric Blue cu text alb doar pentru text de cel puțin 18 px bold (contrast 3,75:1).
- **„Live”:** punctul care pulsează e mint cât timp vin date. Devine gri, cu „Date vechi”, dacă nu mai vin.
- **Modul:**
  - widget-ul fanului și ecranul organizatorului: întunecat;
  - sponsorul: luminos;
  - pagina de start: întunecată.

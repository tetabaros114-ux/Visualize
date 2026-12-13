# VISUALIZE: ghid de implementare pentru design (platforma organizatorului, v3)

Pentru Ștefan și pentru Claude Code. Imaginile `VISUALIZE_v3_1…5.png` arată ecranele. Fișierul `VISUALIZE_organizator_machete_v3.html` le are live, cu animațiile, fontul Outfit și logo-ul incluse. Paginile se deschid cu `?page=acasa`, `alerte`, `multime`, `toalete` sau `camere`.

## 1. Regula de culoare

**Toată interfața folosește doar paleta VISUALIZE, cu un singur accent: Electric Blue.**

| Culoare | Hex | Unde |
|---|---|---|
| Graphite | `#1D1D1F` | text, bannerul critic, numărul de alerte, punctul din grafic |
| Polar White | `#F5F5F7` | fundalul aplicației, pagina activă din meniu, butoanele segmentate, capul de tabel |
| Electric Blue | `#0E84F2` | singurul accent: capacul barelor, bara selectată, butonul principal, comutatoare, linkuri, LIVE, bara de procesare, liniuța paginii active |
| Arctic Blue | `#99E7FD` | mijlocul gradientului de pe bara selectată, zonele desenate pe camere |
| Glacier Blue | `#CBEBF6` | baza gradientului de pe bara selectată |
| (derivate) | `#EEF7FB`, `#F1F3F6`, `#EAEAEE` | selecție (Glacier mai deschis), bare inactive, margini |

**Culorile de stare apar DOAR în cercul / punctul de stare, și doar în nuanțe stinse:** roz prăfuit (Critic / Foarte aglomerat), nisip (Atenție / Aglomerat), salvie (Liber / Rezolvat). Nu apar în text, fundaluri, pastile sau grafice.

Există și o **variantă doar cu albastrurile paletei** (`?status=blue` în machete): Critic = Electric Blue, Atenție = un albastru deschis, Liber = Glacier Blue. Formele iconițelor și cuvintele rămân, ca starea să nu depindă doar de culoare.

## 2. Indicatorul de stare (cerc simplu)

Starea se arată printr-un **cerc**, fără sticlă, umbre sau margini. Lângă el scrie mereu cuvântul (Critic / Atenție / Liber…), pentru cei care nu disting culorile.

- **În alerte:** un cerc de 32 px (40 px în alertă și în detaliu), cu fundal foarte ușor colorat (14%). În el e o iconiță simplă după gravitate, nu după tip: `!` la Critic și Atenție, `i` la Info, `✓` la Rezolvat (Phosphor, `weight="bold"`: `ExclamationMark`, `Info`, `Check`).
- **În tabele, niveluri, liste și pe axa graficului:** un punct plin de 8 px.
- **Tipul alertei** (Cădere, Densitate periculoasă…) e scris doar în text, fără iconiță.

```css
:root{                                   /* nuanțe stinse (implicit) */
  --sr-c:214,104,107; --sr-g:#B04E52;    /* Critic / Foarte aglomerat: roz prăfuit */
  --sy-c:214,162,58;  --sy-g:#8F6A1E;    /* Atenție / Aglomerat: nisip */
  --sg-c:76,160,112;  --sg-g:#3E7D58;    /* Liber / Rezolvat: salvie */
  --sx-c:142,142,150; --sx-g:#5E5E66;    /* Info */
}
html[data-status=blue]{                  /* varianta doar cu albastrurile paletei */
  --sr-c:14,132,242; --sr-g:#0B64B8; --sy-c:90,200,240; --sy-g:#1C7FA6;
  --sg-c:203,235,246; --sg-g:#4F8AA3; --sx-c:160,170,180; --sx-g:#5E6A75;
}
.sq{--c:var(--sr-c);--g:var(--sr-g);width:32px;height:32px;border-radius:50%;
  display:grid;place-items:center;color:var(--g);background:rgba(var(--c),.14)}
.sq.red{--c:var(--sr-c);--g:var(--sr-g)}    .sq.yellow{--c:var(--sy-c);--g:var(--sy-g)}
.sq.green{--c:var(--sg-c);--g:var(--sg-g)}  .sq.grey{--c:var(--sx-c);--g:var(--sx-g)}
.sq.lg{width:40px;height:40px}
.sq.sm{width:8px;height:8px;background:rgb(var(--c))}   /* punctul de stare */
```

## 3. Scara de distanțe

Distanțele folosesc doar valorile **4 · 8 · 16 · 24 · 32 · 48 · 64**. Cu cât două lucruri sunt mai legate, cu atât stau mai aproape.

| Regulă | Valoare |
|---|---|
| marginea paginii (conținut) | 24 |
| între carduri (orizontal și vertical) | 16 |
| marginea interioară a cardurilor, **egală pe toate laturile** | 24 (cardurile compacte din coloana de alerte: 16) |
| între blocurile din card (antet → conținut → subsol) | 16 |
| etichetă ↔ valoare, cifră ↔ text de sub ea | 8 |
| titlu ↔ subtitlu, rândurile unui text scurt | 4 |
| iconiță ↔ text | 8 (în meniu: 16) |
| cercul de stare ↔ text | 16 în carduri, 24 în alertă și în detaliu; butoanele de sub text încep pe aceeași verticală cu textul (32 + 16 = 48) |
| între blocurile meniului (antet → cont → pagini) | 24 |
| între linkurile din meniu | 4 |

Alinieri:
- antetul meniului e centrat pe aceeași linie cu bara de sus (64 px);
- titlul paginii începe la 24 px, ca și cardurile;
- conținutul cardurilor începe la 24 px în interiorul lor.

Înălțimi de controale:
- 32 pentru butoane, pastile și comutatoare segmentate;
- 40 pentru acțiunile din alertă și din detaliu;
- 48 pentru rândurile de tabel și caseta contului;
- 64 pentru bara de sus.

Tokens: `--s1:4px; --s2:8px; --s3:16px; --s4:24px; --s5:32px; --s6:48px; --s7:64px`.

### Șablonul comun al cardurilor

Toate cardurile cu cifre (KPI de pe Acasă și Toalete, zonele de pe Acasă, coloana din stânga de la Mulțime) au aceeași structură, ca textele să cadă pe aceleași linii de la un card la altul:

1. **Antet de 32 px:** iconiță în cerc (opțional) + etichetă; controalele (ⓘ, butoane segmentate, Sortează) sunt centrate vertical pe acest rând, aliniate la dreapta.
2. **La 16 px:** cifra mare, la marginea din stânga a cardului, urmată la 8 px de unitate și apoi de pastila de variație. „Cel puțin” se scrie `≥` în fața cifrei, în gri, ca cifrele să pornească toate din același loc.
3. **La 8 px:** subsolul, un singur rând gri de 12.5 px, cu bucățile despărțite de `·` (8 px de fiecare parte). Nivelul (punct + cuvânt) stă tot aici.

Nimic nu e aliniat în dreapta rândului cu cifra. Comparațiile („față de acum 10 min”) apar doar pe graficele mari, imediat după pastilă.

**Tabelele** n-au fundal pe capul de tabel. Prima coloană începe exact la marginea de 24 a cardului, pe aceeași verticală cu titlul cardului; ultima coloană se termină la marginea din dreapta.

## 4. Meniul din stânga (după referința trimisă)

- **Sus:** doar logo-ul orizontal normal (`HZ-COLOR+BLACK SVG.svg`, 28 px înălțime) și `«` în dreapta pentru restrângere.
- **Contul**, într-un singur loc: caseta cu avatarul clasic de utilizator (cerc gri cu siluetă albă, 32 px; în aplicație vine poza reală a contului), „Hi, User” (14 px, semibold; în aplicație, prenumele) și selectorul `⇅`. Nu apare nicăieri altundeva.
- **Paginile** au iconițe subțiri (`lucide-react`):
  - Acasă, Alerte (cu numărul în pastilă Graphite), Mulțime, Toalete, Standuri, Camere;
  - pagina activă: fundal Polar White, text îngroșat și liniuța Electric Blue lipită de margine.
- **Grupuri care se strâng:**
  - „Zone urmărite”, cu cifrele aliniate la dreapta;
  - „Camere”, strâns;
  - fiecare grup are `…` și `+`.
- **Jos:**
  - cardul „Procesare live 78%”, cu bara din liniuțe Electric Blue și butonul „Adaugă o cameră”;
  - Setări și Ajutor, cu `›`.

## 5. Componentele, în stilul dashboard-ului din video

- **Carduri:** albe, margine `#EAEAEE`, colțuri de 16 px, umbră aproape invizibilă.
- **KPI:** iconiță în cerc, etichetă, `ⓘ` în dreapta; cifră de 30 px + pastilă neutră de variație (`↑ 2 min`); „față de …” în dreapta.
- **Graficul:**
  - bare gri deschis cu capac de 3 px Electric Blue;
  - bara selectată are gradient Electric → Arctic → Glacier, linie punctată și punct Graphite;
  - eticheta e un card alb cu margine.
- **Pragurile** 4 și 6 sunt linii punctate gri, cu punctul de stare pe axă.
- **Alerta** e albă și construită ca o notificare Apple (detalii în secțiunea 6).
- **Barele hașurate** (timpul de la toalete): `repeating-linear-gradient(135deg,#0E84F2 0 4px,rgba(14,132,242,.55) 4px 8px)`.
- **Font:** Outfit (`next/font/google`), cu `font-feature-settings:"tnum"` și `word-spacing:.06em`.

## 6. Alerta, după regulile Apple

Alerta e albă. Singurul accent de culoare e cercul de stare din stânga, cu un semn simplu în el.

| Element | Cum arată | Regula Apple din spate |
|---|---|---|
| Card | alb, margine `#EAEAEE`, colțuri 16 px, umbră moale neutră (`0 16px 32px -12px rgba(29,29,31,.10)`) | culoarea se folosește cu măsură, doar la stare și la acțiunile cheie |
| Stânga | cercul de 40 px cu `!`, pe fundal foarte ușor colorat | iconița stă pe marginea din stânga a notificării; culoare cu măsură |
| Antet | „CRITIC · ACUM 12 S · CAM 4”, 11 px, majuscule, gri | starea e scrisă și în cuvinte, nu doar prin culoare |
| Titlu | „Cădere la Toalete B”: ce s-a întâmplat și unde, scurt | titlul descrie clar și scurt situația |
| Text | o propoziție: „O persoană e întinsă și nemișcată de 21 s.” | textul informativ apare doar dacă adaugă ceva |
| Butoane | maximum 2: „Văzut” (secundar) și „Vezi alerta” (principal, albastru, în dreapta) | titluri de 1–2 cuvinte; acțiunea principală pe partea din dreapta |
| Viață | intră de sus cu un mic recul; un inel discret pulsează în jurul cercului; secundele se derulează live | mișcarea fluidă dă viață interfeței și comunică starea |

Aceeași anatomie (antet mic → titlu → text) e folosită în cardurile din coloana „Alerte active” și în antetul detaliului alertei.

Surse: [Apple HIG – Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications), [Color](https://developer.apple.com/design/human-interface-guidelines/color).

## 7. Animații

| Ce | Cum | Durată / easing |
|---|---|---|
| Intrarea în pagină | fiecare bloc: opacitate 0→1, blur 8px→0, urcă 8 px; la 55 ms unul după altul | 700 ms, `cubic-bezier(.2,.8,.2,1)` |
| Barele | cresc din 0 (`scaleY`, origine jos), la 40 ms una după alta | 950 ms, `cubic-bezier(.3,1.35,.5,1)` |
| Cifrele | se derulează cifră cu cifră (`@number-flow/react`) | 1000 ms |
| Hover pe bară | gradientul apare; eticheta alunecă la bară, iar valoarea se derulează | 380 ms |
| Alerta | intră de sus (−16 px, scale .98, blur → 0) cu recul; inel discret care pulsează în jurul cercului | 800 ms `cubic-bezier(.3,1.35,.5,1)` / 1.6 s |
| LIVE | inel albastru care pulsează | 1.8 s |
| Detaliul alertei | panoul intră din dreapta (+40 px, blur) | 500 ms |

## 8. De știut

- **Logo-ul** vine din `Brand Identity/SVG Logo's`. În Next.js se pune ca SVG în `public/`.
- **Imaginile din camere** sunt ilustrații în paleta voastră. În aplicație vine imaginea reală de la `/video/<cameră>`, cu chenarele și zonele desenate de motor.
- **Atenție e acum galben**, nu portocaliu, ca să rămână doar roșu / galben / verde.
- **Se trec în `DISCLOSURE.md`:** machetele, făcute cu Claude, și fontul Outfit (licență OFL).

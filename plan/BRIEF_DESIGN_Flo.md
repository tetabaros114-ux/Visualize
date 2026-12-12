# Brief de design — VISUALIZE (pentru Flo)

## Ce e produsul
O platformă care transformă camerele unui festival în informație live: cât aștepți la toalete, cât de aglomerat e la fiecare scenă, alerte pentru echipa de siguranță (căderi, zone interzise, mulțime prea densă sau agitată) și cifre reale pentru sponsori. Nu e o aplicație separată pentru fani: ecranul de fan intră în aplicația festivalului, ca widget (schimbare 8 dec: fără parcare și fără ieșiri). Totul anonim: doar cifre, fără fețe.

## De livrat până joi, 10 dec (punctul 5 adăugat pe 7 dec)
1. **Mini identitate pentru VISUALIZE:** logo simplu, 1 culoare principală, 1 de accent, culorile pentru stări (ok / atenție / critic), fonturile.
2. **Tokenii de design** într-un fișier text sau o imagine: culori (hex), fonturi, mărimi, raze de colț, umbre. Ștefan îi pune direct în cod.
3. **Mockup-uri pentru 3 ecrane** (Figma sau chiar schițe fotografiate):
   - **/fan (telefon, ca widget în aplicația festivalului):** toaletele (timp estimat, cea mai rapidă evidențiată) și aglomerația pe zone (liber / aglomerat / foarte aglomerat). Cifre mari, citibile noaptea, dintr-o privire. Gândit ca o bucată care se pune într-o aplicație existentă, nu ca o aplicație întreagă.
   - **/ops (laptop, echipa festivalului):** coloana de alerte (captură, tip, cameră, „Văzut / Rezolvat”), zonele de mulțime cu densitatea (oameni/m²) și starea de agitație, grila de camere.
   - **/sponsor (laptop):** funnel trecători → opriri → intrări cu procente, timpul mediu la stand, grafic pe intervale de 15 minute, butonul de export raport.
4. **Stările:** „se încarcă”, „fără conexiune”, „alertă nouă” (cum atrage atenția fără să fie stresantă), „nimic de raportat”.
5. **Slide-urile pentru pitch** (după scenariul din documentul „VISUALIZE — pitch HACKSTAGE”), în identitatea VISUALIZE:
   - 1: titlu VISUALIZE + o imagine cu o mulțime la festival;
   - 2: trei coloane Fan / Organizator / Sponsor, câte o cifră mare (78% spun că toaletele sunt frustrarea nr. 1 · 359 de cazuri medicale într-o zi · sponsorii cer date, nu „expunere”);
   - 3: schema simplă cameră → YOLO → zone → 3 ecrane;
   - 4: cine plătește și ce primește (organizator, sponsor, fan gratis);
   - 5: final, VISUALIZE + cele 4 module (toalete, stand, siguranță, mulțime).
   Între 3 și 4 vine demo-ul live, fără slide-uri. Prezentarea e și livrabil la predare (13 dec, 10:00–11:00).

## Principii
- Se citește dintr-o privire. O cifră mare contează mai mult decât un grafic.
- Fanul vede doar ce-l ajută acum. Organizatorul vede tot. Sponsorul vede doar standul lui.
- Dark mode pentru /ops (stă pornit toată noaptea), luminos pentru /fan.
- Fără fețe pe ecranele publice; pe /ops capturile de la alerte apar mici, cu opțiune de blur.
- **Fără numele sau logo-ul Beach Please / Nibiru** pe slide-uri sau în aplicație: regulamentul interzice mărcile altor firme fără permisiune. Spunem „un festival de pe litoral”.
- Dacă logo-ul sau vreo imagine e făcută cu AI, se notează (regulamentul cere marcarea conținutului generat cu AI) și îi spui lui Ștefan, ca s-o treacă în DISCLOSURE.md.

## Pentru pitch (după ce sunt gata ecranele)
- 1 slide cu „o seară la festival”: toalete → stand → mulțime → alertă.
- Capturi curate ale celor 3 ecrane, pentru slide-uri.

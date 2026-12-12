# Prompturi pentru Claude Code — în ordinea în care le rulezi

Pune `CLAUDE.md` în rădăcina proiectului înainte de primul prompt. Fiecare prompt presupune că cel dinainte e gata și testat.
Regula: după fiecare prompt, rulezi pe un clip din `data/` și verifici cu ochii înainte să treci mai departe.

---

## 00 · Setup
```
Citește CLAUDE.md. Creează structura de foldere descrisă acolo (engine/, web/, config/, data/, models/)
și, înainte de primul commit, .gitignore-ul din CLAUDE.md (fără videoclipuri, modele, .venv, node_modules).
Pentru engine: venv făcut cu /opt/homebrew/opt/python@3.11/bin/python3.11 (NU cu python3, care e
Python-ul Apple 3.9), dependențele din CLAUDE.md inclusiv lap, și un script care verifică dacă
PyTorch vede MPS. Modelele NU se descarcă: copiază-le din ~/Downloads/HackStage/models/ în models/
(yolo26s.pt, yolo26n.pt, yolo26n-pose.pt; yolo26n-obb.pt nu mai e nevoie).
Pentru web: proiect Next.js (App Router, TypeScript, Tailwind) în web/.
Copiază clipurile din ~/Downloads/HackStage/date/ în data/ (aceleași subfoldere), fără fișierele .pt
care au rămas acolo.
Adaugă config/cameras.json cu 3 camere: cam_live (sursa 0), cam_booth_test
(data/stand/OneStopMoveEnter1front.mpg), cam_crowd_test (data/linie/shibuya_crossing.webm, pornit de la ~25 s).
Creează config/zones/cam_booth_test.json din coordonatele din plan/ZONE.md (copiate exact, nu inventate).
Zonele pentru cam_live și cam_crowd_test se desenează în /admin, peste cadrul real.
La final spune-mi comenzile ca să pornesc engine-ul și web-ul.
```

## 00b · Ceva vizibil până la 11:30 (înainte de motorul complet)
```
Cel mai repede posibil, înainte de restul motorului: camera 0 → yolo26s.pt pe persoane cu tracking
ByteTrack → server FastAPI cu /video/cam_live (MJPEG cu chenare și ID-uri) și un contor „oameni în cadru”
afișat peste video. O pagină web simplă (sau direct URL-ul MJPEG) care le arată pe amândouă.
Fără zone și fără module încă. Scopul e ca juriul să vadă ceva care merge dacă trece pe la masă.
```

## 01 · Motorul video
```
Construiește motorul din engine/ conform CLAUDE.md:
- o sursă pe cameră (index webcam, fișier în buclă sau RTSP), citită pe un thread separat,
  procesată la fps-ul din config (implicit 10);
- detecție YOLO26 cu tracking ByteTrack (persist), filtrat pe clasele cerute de modulele camerei;
- track-urile mai scurte de ~1 s (10 cadre la 10 fps) se ignoră: pe 7 dec, ByteTrack a dat
  18 ID-uri pentru câțiva oameni în clipul CAVIAR;
- orice rezoluție și orientare (inclusiv video vertical), zonele sunt în pixelii cadrului original;
- încărcarea zonelor din config/zones/<camera_id>.json, cu teste punct-în-poligon
  (punctul de jos-centru al chenarului) și detectarea trecerii unei linii cu direcție;
- o interfață comună pentru module: primesc track-urile cadrului și emit evenimente
  în schema din CLAUDE.md;
- server FastAPI: /ws (evenimente), /state (ultima valoare pe modul/cameră/zonă),
  /cameras, /video/{camera_id} (MJPEG cu chenare, ID-uri, zone și linii desenate).
Încă fără module reale: fă un modul „debug” care emite numărul de persoane din cadru.
Testează pe sursa 0 și pe un clip.
```

## 02 · Modulul booth (stand)
```
Implementează engine/modules/booth.py după regula din CLAUDE.md:
zone corridor / front / inside, ID-uri unice pe track, opriri peste stop_seconds cu viteză mică,
intrări peste enter_seconds, timp mediu, agregare pe intervale de 15 minute.
Emite un metric la fiecare 2 secunde. Fă un fișier config/zones/ de exemplu pentru cam_live.
Ignoră track-urile mai scurte de 1 s și nu număra de două ori un om care iese și reintră în cadru
(un track nou care apare la < 1,5 s și < 40 px de unul pierdut e același om).
Testează pe cam_booth_test, unde rezultatul corect se știe: OneStopMoveEnter1front = 1 om care
se oprește și intră; ThreePastShop1front = 3 trecători, 0 opriri, 0 intrări. Afișează diferența.
Nu folosi pexels_foodtruck.mp4 pentru test: picioarele oamenilor ies din cadru.
```

## 03 · Modulul toilets (coadă de oameni)
```
Implementează engine/modules/toilets.py: oameni în zona queue, treceri pe service_line pe minut,
timp estimat = oameni / debit, netezit cu medie mobilă exponențială, plus valoare implicită
din params cât încă nu există debit. Emite la fiecare 2 secunde.
Testează pe filmarea noastră cu camera sus și raportează eroarea față de ground truth.
Pe pexels_queue_street.mp4 (filmat din lateral) se așteaptă subnumărare (~65% pe 7 dec,
din cauza ocluziei): e normal, nu ajusta pragurile după el.
```

## 04 · Modulul crowd (densitate + agitație)
```
Implementează engine/modules/crowd.py după regulile crowd din CLAUDE.md:
1) densitate: oameni în fiecare zonă `crowd` (YOLO pe persoane, cu tiling 2×2 pe cadre mari) / area_m2,
   netezită pe ~3 s; nivel verde < 4/m², galben 4–6/m², roșu > 6/m² (praguri în params);
2) agitație: optical flow Farneback (OpenCV) pe zona decupată, micșorată la ~320 px, în tonuri de gri;
   mișcarea medie + cât de împrăștiate sunt direcțiile, comparate cu mediana ultimelor ~60 s;
   agitat = > 3× baza și peste un minim absolut, continuu peste ~1,5 s (toate în params);
3) alerte: agitație singură → galben „verificați camera”; densitate roșie + agitație → alertă roșie
   kind "crowd" cu captură, prin același canal ca safety. Emite un metric la fiecare 2 secunde.
Testează densitatea pe cam_crowd_test (shibuya, secundele 25–50): pe 8 dec YOLO a prins doar ~30%
din oameni acolo, deci afișează „cel puțin X”. Testează agitația pe cam_live: stăm liniștiți în zonă,
apoi fugim brusc; alerta trebuie să apară în ~2 s și să NU apară cât mergem normal.
```

## 05 · Scheletul web
```
În web/: un hook useFestivalStream care se conectează o singură dată la ws://localhost:8000/ws,
ia snapshotul inițial din /state, ține starea pe modul/cameră/zonă și se reconectează singur.
Layout cu navigare între /fan, /ops, /sponsor, /admin. Indicator de conexiune live/offline.
Tokenii de design (culori, fonturi, raze, umbre) într-un singur fișier, ca să-i înlocuiesc
cu cei de la Flo. Componentă VideoTile care afișează /video/{camera_id}.
```

## 06 · Ecranul /fan (mobil întâi)
```
Pagina /fan, gândită pentru telefon:
- Toalete: fiecare bloc cu timpul estimat, cel mai rapid evidențiat;
- Aglomerație: fiecare zonă (de ex. „Scena principală”) ca liber / aglomerat / foarte aglomerat, din densitate;
- Ultima actualizare („acum 3 s”). Fără video pe ecranul public.
Respectă mockup-ul lui Flo dacă există în design/; altfel un design curat, cu contrast mare
și cifre mari.
Fă și /embed/fan: aceleași date, fără meniu și fără header, gândit să fie afișat în aplicația
festivalului (webview). Pentru demo, o pagină care îl arată într-un cadru de telefon.
```

## 07 · Ecranul /sponsor
```
Pagina /sponsor: funnel trecători → opriri → intrări cu procentele dintre pași, timp mediu
la stand, grafic pe intervale de 15 minute, VideoTile cu camera standului (persoane blurate dacă
e activat). Buton „Exportă raport” care generează un CSV (și, dacă rămâne timp, un PDF de o pagină).
```

## 08 · Modulul safety
```
Implementează engine/modules/safety.py, două reguli:
1) restricted: punctul de jos-centru în zona restricted peste restricted_seconds → alertă cu
   captură JPEG (în memorie, base64) și pauză de alertă pe track;
2) fall: cu YOLO26-pose, trunchiul aproape orizontal + chenar mai lat decât înalt + mișcare mică,
   continuu peste fall_seconds → alertă. Așezat, aplecat sau ghemuit nu trebuie să declanșeze.
Rulează pose doar pe camerele cu safety activ. Scrie un test pe data/cadere/
(Rest_FallOnFloor = trebuie alertă, Rest_InChair = fără alertă) și pe filmările noastre.
Dacă avem models/fall_ft.pt, folosește-l ca semnal suplimentar (vot: poză + clasificator).
```

## 09 · Ecranul /ops
```
Pagina /ops pentru organizator și echipa de siguranță:
- Coloana de alerte (cădere, zonă interzisă, mulțime): cele noi sus, cu captură, tip, cameră, durată, butoane „Văzut” / „Rezolvat”,
  sunet scurt la alertă nouă;
- Mulțime: fiecare zonă `crowd` cu densitatea (oameni/m²), nivelul colorat și starea de agitație;
- Grilă cu VideoTile pentru camerele active.
```

## 10 · Integrarea: API-ul și pagina /api
```
VISUALIZE se integrează în aplicația festivalului, nu e o aplicație separată pentru fani.
Asigură-te că /state și /ws au CORS deschis pentru citire și că /embed/fan merge într-un iframe.
Fă pagina /api: o pagină scurtă cu endpoint-urile (/state, /ws, /embed/fan), un exemplu de
eveniment pentru fiecare modul (toilets, booth, safety, crowd) și 5 rânduri de cod care arată
cum ar afișa aplicația festivalului timpul la toalete.
```

## 11 · /admin: editor de zone + surse
```
Pagina /admin:
- lista camerelor din /cameras, cu fps real și starea fiecăreia;
- comutare a sursei unei camere (webcam ↔ fișier) din interfață, pentru backup în demo;
- editor de zone: îngheață un cadru, desenez poligoane și linii cu click, aleg tipul și id-ul
  (la zonele `crowd` introduc și suprafața reală, `area_m2`),
  salvez în config/zones/<camera_id>.json prin backend, iar motorul reîncarcă zonele fără restart.
```

## 12 · Calibrare și pregătirea demo-ului
```
Fă un script de evaluare care rulează fiecare modul pe clipurile din data/ și compară cu
data/ground_truth.json (eroare absolută și procentuală), apoi afișează un tabel.
Ajustează pragurile din params unde eroarea e mare și spune-mi ce ai schimbat.
Adaugă modul „demo”: o singură comandă pornește engine-ul și web-ul, cu surse de backup
configurate, și un ecran /admin verde când totul merge.
```

---

## Dacă ceva nu merge
- `No module named 'ultralytics'` → rulezi cu Python-ul greșit: activează venv-ul sau folosește
  /opt/homebrew/opt/python@3.11/bin/python3.11.
- Tracking-ul cere `lap` și încearcă să-l descarce → `pip install lap` în venv (e deja în Python-ul Homebrew).
- Densitate prea mică într-o mulțime densă → normal pentru YOLO (~30% pe shibuya); tiling 2×2 ajută puțin. Afișăm „cel puțin X”.
- Alertă de agitație când oamenii doar merg → crește pragul (×3) sau durata minimă în params.
- Mac lent → modelul `n` în loc de `s`, mai puține fps, `imgsz` mai mic.
- Tracking care pierde oameni → camera mai sus, `conf` mai mic, alt tracker (BoT-SORT).
- Alarme false la cădere → `fall_seconds` mai mare, prag de mișcare mai strict.
- Sala întunecată → `conf` mai mic, camera mai aproape, lumina telefonului dacă e nevoie.

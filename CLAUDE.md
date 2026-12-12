# VISUALIZE — context pentru Claude Code

> Descrierea de la înscriere: „Tracking video live la festivaluri: parcare, cozi, toalete, alerte de siguranță și trafic la standuri”.
> **Schimbare 8 dec:** am scos parcarea și cozile la ieșiri. Am adăugat modulul `crowd` (densitate + agitație în mulțime). VISUALIZE nu e o aplicație separată pentru fani: datele ajung în aplicația festivalului printr-un API și un widget (`/embed`).

> **Schimbare 12 dec (are prioritate față de tot ce scrie mai jos despre demo live, scena cu benzi, iPhone și /admin):**
> - **La prezentare NU avem voie cu demo live:** nici camera, nici scena cu benzi. Toate sursele sunt clipuri înregistrate, rulate în buclă **la viteză reală** (nu mai repede) și procesate în timp real, ca niște camere.
> - Câte o cameră pe clip (în `config/cameras.json`):
>   - `cam_queue_few`, `cam_queue_many` (toilets): `data/sintetic/toilets_queue_few|many`
>   - `cam_queue_demo` (toilets, zonele `cam_queue_real`): `data/coada/laziz_demo.mp4` (secundele 1180–1230 din filmarea brută), coada de la **ridicarea comenzii** la un local (oamenii au plătit și își așteaptă mâncarea), filmată din spate cu acordul managerului. Zona `queue` = unde așteaptă, `service_line` = pe unde pleacă cu comanda. `default_served_per_min` = 1,8 (numărat manual de Luca: 6 plecări în 201 s). **Verificare cu lista lui Luca (12 dec, filmarea brută 620–825 s, `data/ground_truth.json`): regula de plecare nu trece** (24 de plecări numărate față de 6 reale: 1 pereche din 3 prinsă, 22 false; fără oamenii pierduți după ieșire: 10 numărate, 9 false; YOLO vede 8–9 oameni din 14–17). De aceea **la Laziz pe ecran apare doar „cel puțin X oameni așteaptă”, fără plecări și fără timp estimat** (`count_departures` false în `config/zones/cam_queue_real.json`); clipul a rămas 1180–1230 s. **Blur (decizie 12 dec, după-amiază): implicit FĂRĂ blur peste tot** (flux, `/`, `/ops`, mai târziu `/demo` și `/prezentare`); avem acordul clienților și al managerului. Rămâne un comutator „Blur” vizibil (`web/components/BlurToggle.tsx`, implicit oprit, `GET/POST /blur` în engine, starea e comună tuturor ecranelor): pornit = modul din `blur_people` al camerei (`"heads"`: blur puternic, `blur_sigma` = 1,5% din lățime, pe capul fiecărui om detectat = partea de sus 30% din chenar (`blur_head_frac`), dar cel puțin 0,6 × lățimea chenarului, ținut încă 0,7 s după ce YOLO pierde omul (`blur_hold_s`); plus blurul ușor pe tot cadrul, nivelul „Ușor”, `blur_light_sigma` = 0,002). `/fan` și `/embed/fan` nu au video. Claude Code nu se uită la cadre neblurate ale clienților reali: verifică pe clipurile sintetice sau pe cifre.
>   - `cam_booth` (booth): `data/sintetic/booth_busy`
>   - `cam_fall` (safety): `data/sintetic/fall_yes_plaza`
>   - `cam_restricted` (safety): `data/sintetic/restricted_backstage`
>   - `cam_crowd` (crowd): `data/linie/shibuya_crossing.webm`, bucla 25–30,6 s. **Clipul e montat din mai multe cadre** (tăieturi la 12,5 / 30,7 / 36,2 / 39,1 / 45,8 / 49,4 / 52,0 / 54,4 s, suprapunere la ~20 s), deci NU se poate rula 25–50 s cu o singură zonă: cadrul fix, pe care e desenată zona, e 20,8–30,6 s (`start_s` poate coborî până la 21 pentru o buclă de 9,6 s)
>   - `cam_booth_test` rămâne pentru testul cu CAVIAR; `cam_live` e doar opțional, nu în demo.
> - Fiecare sursă are `start_s` (și opțional `end_s`) configurabil și se repornește cu `POST /cameras/{id}/restart`, ca în prezentare să pornim clipul exact când vorbim despre el.
> - **Clipurile Blender (`data/sintetic/`) sunt animate la 24 fps, dar `.mp4`-urile sunt scrise ca 30 fps** (480 de cadre = 20 s de scenă). De aceea au `"fps": 24` în `cameras.json`; timpii din `events.csv` / `ground_truth_per_frame.json` sunt în secunde de scenă (24 fps). Fiecare are și zonele lui, convertite în `config/zones/<camera_id>.json` cu `engine/tools/convert_blender_zones.py`.
> - Zonele noi se desenează în pagina web `/tools/zones?camera=<camera_id>&t=<secunda>` (click pe colțuri, butoane pentru tip, „Salvează” scrie `config/zones/<camera_id>.json` prin `POST /zones/{id}` din engine). `engine/tools/draw_zones.py` (fereastră OpenCV) rămâne doar ca rezervă: pe Mac tastele din fereastră nu au mers. **Editorul din `/admin` nu mai e prioritate.**
> - **Motorul (12 dec):** `engine/pipeline.py` → `Processor` (detector → `tracks.TrackManager` → module → desen), folosit și de server, și de `engine/tools/run_clip.py` (test pe clip, mai repede decât timpul real). `geometry.py`: zone/linii, scalate automat la rezoluția cadrului. `tracks.py`: poziția = jos-centru; oameni `confirmed` după 1 s; lipire ID nou la < 1,5 s și < 40 px de unul pierdut; treceri cu bandă de 12 px și confirmare 0,4 s (fără dus-întors din chenare care sar). Module: `engine/modules/base.py` (`on_frame(FrameTracks)`, `emit(type, zone_id, data)`), registrul în `modules/__init__.py`; `debug` e pornit pe orice cameră (oameni pe zonă, treceri pe linie). Teste: `engine/.venv/bin/python -m engine.tests.test_core`.
> - **Limite măsurate pe `cam_queue_many`:** în culoarul cozii YOLO vede ~8 din ~15 oameni (se acoperă unii pe alții; imgsz mai mare nu ajută); `Q1_entry` iese exact (2 intrări, 1 ieșire), dar `Q1_served` = 0 din 3: omul din față trece linia doar ~35 px înainte să dispară în cabină. Pentru `toilets`: plecare = trecere **sau** om confirmat care dispare lângă `service_line`. Pe `cam_queue_demo` linia are treceri în ambele sensuri (oameni care se mișcă lângă mese): `toilets` numără trecerile nete pe om.
> - **Modulul `toilets` (12 dec, `engine/modules/toilets.py`):** pentru `queue_shape` `cluster` (Laziz): plecare = un om confirmat iese din zona `queue` (piciorul văzut în afara ei; cine e pierdut de tracker în zonă nu contează) după ≥ 2 s în ea (`min_in_queue_s`) și nu revine `depart_hold_s` (5 s); dacă e pierdut după ieșire, un om nou apărut în zonă la < 80 px de el = a revenit; linia `service_line` e opțională și se ignoră (pe Laziz tăia tejgheaua unde oamenii mănâncă). Pentru `line` (Blender) rămâne regula cu linia: plecare = omul ajunge de partea de plecare a `service_line` și rămâne 2 s (sau dispare acolo), dacă înainte a fost de partea de așteptare sau a apărut la < 60 px de linie; cine revine nu se numără; plus omul confirmat care dispare la < 60 px de linie, mergând spre ea (`count_disappear`, implicit doar pentru `line`). Două plecări la < 1,5 s și < 80 px pe linie = una (`dedup_s`, `dedup_px`). Oameni la coadă: `queue_shape` `line` = max(YOLO, după lungime: dacă vecinii sunt la ≤ 1,5 × `spacing_m` unul de altul, coada e compactă și n = cel mai îndepărtat / spacing; altfel n = câți se văd); `cluster` = doar YOLO, „cel puțin X” (Laziz); cu `people_memory_s` > 0 (implicit 0 = oprit), un om văzut în zonă în ultimele N secunde se numără în continuare, chiar dacă YOLO l-a pierdut în cadrul curent, și iese din memorie imediat ce e văzut în afara zonei (evenimentul are și `people_memory`). **`spacing_m` = 0,5 m: valoarea vine din clipul de test `toilets_queue_many`** (spațierea măsurată acolo; rămâne param). Timp estimat = oameni / ritm, ritmul pornind de la `default_served_per_min` (prior de 2 min) spre cel măsurat, netezit. Params noi: `count_departures` false = doar oamenii la coadă (evenimentul are `served_per_min`, `est_wait_min` null și `rate_source` "off"); `count_lost_after_exit` false = la `cluster` nu se numără omul pierdut de tracker după ieșire. Evaluare: `engine/.venv/bin/python -m engine.tools.eval_toilets` (opțiuni `--truth`, `--truth-people`, `--extra`, `--param cheie=valoare`). Rezultate: `few` oameni 2–3 din 3, plecări 4/4; `many` oameni 13–14 (YOLO 7) din 15, plecări 2 din 3 (fără dubluri; cea de la 18 s e ratată: omul dispare în cabină fără să treacă linia).
> - **Oamenii care așteaptă la Laziz, numărătoare mai bună (12 dec, `engine/tools/exp_queue_count.py`; toate cifrele în `data/coada/exp_queue_count.json`):** față de numărătoarea lui Luca (620–825 s, 21 de momente, 14–17 oameni; acuratețe = 1 − eroarea medie / media lui Luca): actual (`yolo26s`, imgsz 960) 55%, cu memorie de 3 s 72%; `yolo26s` la imgsz 1280 68% (conf 0,10 / 0,15 nu aduc nimic: 68–69%), cu memorie de 3 s 83%; `yolo26m` la imgsz 1280 71%, **cu memorie de 3 s 86%**; cadrele 4K pe bucăți 2×2 + întreg, fără tracker, 92% (3×2: 91%). **Aplicat pe `cam_queue_real`:** `"model": "yolo26m.pt", "imgsz": 1280, "conf": 0.25` în `cameras.json` și `people_memory_s: 3.0` în `config/zones/cam_queue_real.json`. Verificat prin motor (`exp_queue_count --verify`, continuu 610–821 s): afișat în medie 13,0 față de 14,9 (84%), 80 ms/cadru = 12,4 cadre/s, cu engine-ul live (4 camere) pe același GPU. **Cu memoria, cifra poate trece peste numărul real** (în 4 din 21 de momente a fost cu 0,5–2 peste Luca), deci „cel puțin X” nu mai e garantat. `cam_queue_demo` (cea din demo) folosește același fișier de zone, deci primește memoria de 3 s la următoarea repornire a engine-ului, dar a rămas pe `yolo26s` / imgsz 960 (combinația asta a dat 72% pe 620–825 s); trecută pe `yolo26m` / 1280 ar încetini și celelalte camere. Varianta 4K pe bucăți nu e aplicată: cere sursa 4K (clipul din demo e 1080p) și numărare pe detecții în `toilets`, iar detectorul singur ține 6,4 cadre/s doar dacă are GPU-ul aproape numai pentru el (4,3 cu GPU-ul încărcat). `yolo26m.pt` a fost descărcat prin Ultralytics direct în `models/` (nu e în `~/Downloads/HackStage/models/`).
> - **Totalurile modulelor** (plecări, ritm, pâlnia de la stand) se adună peste buclele clipului; **`POST /cameras/{id}/restart` (și repornirea din prezentare) le resetează** pentru camera aceea (modulele se construiesc din nou), ca pâlnia și plecările să pornească de la zero în fața juriului.
> - **Modulul `booth` (12 dec, `engine/modules/booth.py`):** trecător = a fost în `corridor`; oprire = timp cumulat cu viteză mică (< 0,5 m/s cu `world_xy_m`, altfel < 30 px/s) în `front` ≥ `stop_seconds` (4 s), iar mișcări sau ieșiri scurte (chenar care sare) nu resetează; intrare = ≥ 2 s în `inside`; cine intră fără oprire numărată se numără și la opriri (funnel; `stopped_front_only` separat). Totalurile nu se resetează la bucla clipului; agregare pe intervale de 15 min (`history`). Evaluare: `engine/.venv/bin/python -m engine.tools.eval_booth`. Pe `cam_booth`: trecători 25/27, opriri 10/15 (din `front`: 5/10, în grupuri YOLO vede 2–5 din 7), intrări 5/5, timp mediu 8,8 s față de 9,3 s. Pe CAVIAR (384×288) track-urile se rup (16 trecători, 2 intrări din 1).
> - **Web (12 dec):** brandul lui Flo e în cod: paleta (Graphite `#1D1D1F`, Polar White `#F5F5F7`, Electric Blue `#0E84F2`, Arctic Blue `#99E7FD`, Glacier Blue `#CBEBF6`) ca tokeni în `web/app/globals.css`, fontul Outfit (`next/font/local`), logo-urile în `web/public/brand/`. Culorile de stare (Flo): ok/liber/rapid Mint Green `#39D5A2`, atenție/aglomerat/moderat Warm Yellow `#F5D46A` (și alertele de atenție, fără portocaliu), critic/foarte aglomerat/lung Coral Red `#FF6174`, info/cameră oprită gri `#8E8E93`; mereu cu iconiță + cuvânt. Pe graphite se folosesc direct (și ca text); pe fundal deschis doar ca fundal de etichetă cu text graphite; text colorat pe deschis = variantele `*-ink` (`#067F5D`, `#876E0B`, `#D0334E`, `#707075`, ≥ 4,5:1). Ecranele cu meniu stau în `web/app/(screens)/`: `/` camere, `/fan` (widget-ul într-un cadru de telefon, prin iframe la `/embed/fan`), `/sponsor` (pâlnia, timpul mediu, grafic pe minut / pe 15 min, export CSV, print). `/embed/fan` e fără meniu. Numele afișate fanilor vin din `public_name` / `public_kind` din `cameras.json`.
> - **Modulul `crowd` (12 dec, `engine/modules/crowd.py`), doar densitatea:** camerele cu `tiles` în `cameras.json` (implicit 2×2 dacă singurul modul al camerei e `crowd`; doar pe cadre de cel puțin 1280 px lățime) folosesc `TiledPersonDetector` (`engine/detector.py`): YOLO pe cadrul întreg + bucăți suprapuse, într-un singur lot, fără tracking (`merge_tiled` scoate dublurile dintre treceri); `detect_every` = o detecție la N cadre procesate, ca fluxul să rămână fluid. Oameni în zonă = detecțiile cu punctul de la sol în zona `crowd` (fără cei din `exclude`); densitate = media numărătorilor pe `smooth_s` (3 s) / `area_m2`; verde sub `density_yellow` (4/m²), galben sub `density_red` (6/m²), roșu peste. Evenimentul are `at_least: true` (pe ecran „cel puțin X/m²”), `people_now`, pragurile și `agitation: null`, `agitated: false`: **agitația are doar locul în cod** (`_agitation`, descrisă în docstring). `foot_from_head` (opțional, pentru camere care filmează razant): punctul de la sol se calculează din creștetul capului. Media ține peste buclele clipului; repornirea camerei o resetează. Evaluare: `engine/.venv/bin/python -m engine.tools.eval_crowd`.
> - **`cam_crowd` (12 dec), zona și suprafața:** zona `C1` (propusă de Claude Code, de verificat în `/tools/zones?camera=cam_crowd&t=26`) e pe asfaltul dintre trecerea din fundal și cea din față, cu colțul din stânga-jos tăiat (schela). **`area_m2` = 174,7 m²** (≈ 13 m lățime în fundal, 7,7 m în față, 15,6 m adâncime), calculată din dungile trecerilor (45 cm + 45 cm = 0,9 m): (1) pe „fundalul” cadrului (percentila 80 a luminozității pe 9,8 s, care scoate oamenii) perioada dungilor pe orizontală e 100 px pe rândul y≈240 și 169 px pe y≈1005, deci scara laterală crește liniar cu y: `px_per_m_slope` × (y − `horizon_y`), cu orizontul la y ≈ −800 (deasupra cadrului); (2) scara pe adâncime vine din dungile trecerii din mijloc (diagonala), potrivite ca drepte echidistante la 0,9 m pe sol: ~24 px/m la y=700 față de ~156 px/m lateral, adică aparatul filmează la ~9° sub orizontală; (3) verificări: dungile diagonalei ies la 42° față de celelalte treceri (plauzibil pentru o diagonală), iar percentila 85 a înălțimii chenarelor YOLO e 1,6–1,8 m pe tot cadrul. Calibrarea stă în `params.ground` din `config/zones/cam_crowd.json`; cu ea, **`area_m2` se recalculează singură la „Salvează” în `/tools/zones`** (`geometry.ground_area_m2`). Incertitudine ~±20% (cu dungi de 50 cm ar fi 216 m²; poziția orizontului între −650 și −950 o schimbă cu ±1%).
> - **`cam_crowd`, rezultate (25–30,6 s):** în cameras.json e modelul `yolo26n.pt` cu bucăți 3×2 + cadrul întreg, o detecție la 5 cadre (2 pe secundă, ~165 ms fiecare): 38 de oameni văzuți în zonă → **„cel puțin 0,21/m²”, mereu verde**. Cu `yolo26s.pt` și 2×2 (ce ceruse Ștefan): 16 oameni (0,09/m²), ~210 ms; fără bucăți: 1 om. În tot cadrul YOLO vede ~90 din vreo 200+ (pe un decupaj numărat de mână: 13 din ~37 de capete, cam o treime). Cu pragurile din literatură (4 și 6/m²) clipul nu poate ajunge la galben: și densitatea reală e sub ~1/m². Cu camera de mulțime pornită, celelalte trei camere scad de la ~9,8 la ~8 cadre/s. În flux: zona în culoarea nivelului, eticheta „cel putin X/m2 | N oameni vazuti”, un punct pe capul fiecărui om numărat și o linie până unde stă.
> - **`/ops` (12 dec, `web/app/(screens)/ops/page.tsx`):** ecran pe fundal graphite, în meniu ca „Siguranță”: pentru fiecare zonă `crowd` fluxul camerei, eticheta nivelului, „Densitate, cel puțin X oameni/m²”, scala cu pragurile, oamenii văzuți și suprafața; comutatorul „Blur”; secțiunea „Alerte” e doar un loc gol până la modulul `safety`. `/fan` arată densitatea sub numele zonei, lângă etichetă. Eticheta comună: `web/components/LevelPill.tsx`.
> - **Zone `exclude` (12 dec):** orice om cu punctul de jos-centru SAU centrul chenarului într-o zonă `exclude` e ignorat de toate modulele camerei (nu apare în `people`, nu are chenar în flux, dar capul îi rămâne blurat). Omul rămâne urmărit: când intră în `exclude`, zonele în care era se închid ca ieșiri reale (la cozile `cluster`, cine pleacă din coadă în zona exclude și nu revine 5 s se numără ca plecare); când iese, e același om. Buton „Zonă exclude” în `/tools/zones`.
> - **Cadre pentru unelte:** `GET /frame/{id}?t=` arată ca fluxul camerei (neblurat cât timp comutatorul „Blur” e oprit); cu „Blur” pornit e blurat, iar `raw=1` îl dă neblurat doar pentru cereri de pe localhost (unealta de zone); cadrul stă în memorie, cu `Cache-Control: no-store`; `light=` și `stream=1` sunt pentru `/tools/blur?camera=&t=` (același cadru cu 3 niveluri ale blurului ușor).
> - **Securitate (verificare 12 dec):** în git (și în istoric) nu e nicio cheie, niciun `.env`, clip sau model; `.gitignore` acoperă acum și `.env*`, `*.pem`, `*.key`, clipuri și modele din orice folder (inclusiv `.MOV`). **Capturile alertelor nu pleacă pe `/state` și `/ws`** (acolo ascultă și `/fan`, `/embed/fan`, `/sponsor`): `bus.publish` scoate orice câmp `snapshot` din `data` și lasă `snapshot_id`; captura stă doar în memorie (ultimele 50) și se ia cu `GET /ops/capture/{snapshot_id}`, care răspunde doar de pe acest calculator sau cu antetul `X-Ops-Key` egal cu variabila de mediu `VIS_OPS_KEY`. Modulul `safety` emite `snapshot` ca în schemă, iar `/ops` afișează captura cu `<img src="{engine}/ops/capture/{snapshot_id}">`. **Uneltele merg doar de pe acest Mac:** `/frame` și `GET/POST /zones` au `require_local` (adresa conexiunii e loopback sau chiar adresa Mac-ului; `Host`, `Origin` și `Sec-Fetch-Site` nu sunt ale altui site), iar paginile `/tools/*` răspund cu 403 dacă nu sunt deschise cu `http://localhost:3000` (`web/proxy.ts`; în Next 16 „middleware” se numește „proxy”). Rămân publice și fără autentificare: `/cameras`, `/state`, `/ws`, `/video` (neblurat cât e „Blur” oprit), `POST /blur` și `POST /cameras/{id}/restart`; engine-ul și Next ascultă pe toate interfețele. Teste: `engine/.venv/bin/python -m engine.tests.test_security`.
> - **Link public pentru juriu (12 dec):** site-ul cere datele publice de la engine prin același domeniu, la `/engine/...` (rewrite-uri în `web/next.config.ts` spre `ENGINE_URL`, implicit `http://127.0.0.1:8000`): `/engine/state`, `/engine/cameras`, `/engine/cameras/{id}/restart`, `/engine/video/{id}`, `/engine/blur` și `/engine/ws` (WebSocket-ul trece prin rewrite); `engineUrl()` din `web/lib/engine.ts` întoarce `/engine`. Dacă WebSocket-ul nu se deschide, magazinul comun citește `/engine/state` o dată pe secundă (fără alerte: ele vin doar pe WebSocket) și reîncearcă WebSocket-ul la 5 s. Uneltele din `/tools` vorbesc direct cu portul 8000 (`engineLocalUrl()`); `/frame`, `/zones` și `/ops/capture` nu trec prin Next. **`web/proxy.ts`:** o cerere „vine prin tunel” dacă are antete Cloudflare (`Cf-Connecting-Ip`, `Cf-Ray`, `Cdn-Loop`), `X-Forwarded-Proto: https` sau un `X-Forwarded-For` care nu e o singură adresă locală ori privată (Next pune el `X-Forwarded-For` pe orice cerere, deci simpla lui existență nu înseamnă tunel). Prin tunel dau 403: `/tools/*`, `/camere` și `/engine/video/<cameră cu blur_people>` (oameni reali; constanta `TUNNEL_SHOWS_REAL_PEOPLE` din `proxy.ts`). `<LocalOnly>` (`web/components/LocalOnly.tsx`) ascunde ce e în el când site-ul nu e deschis local: e pregătit pentru linkurile spre `/camere`, dar încă nu e pus în meniu și pe pagina de start. **Tunelul:** `cloudflared tunnel --no-autoupdate --protocol http2 --url http://localhost:3000` (QUIC e blocat pe rețeaua de la hackathon); adresa `*.trycloudflare.com` se schimbă la fiecare pornire, iar `allowedDevOrigins: ["*.trycloudflare.com"]` e în `next.config.ts`. În modul dev pagina nu pornește fără WebSocket-ul HMR al lui Next, iar juriul vede și editările în lucru: pentru link-ul final e mai sigur un build de producție. Prin tunel, fluxul video e limitat de viteza de upload (măsurat: 175–310 KB/s, adică 1–2 cadre/s la `cam_crowd`).
> - Pasul „ceva vizibil” devine: `cam_queue_many` → YOLO + ByteTrack → MJPEG cu chenare și ID-uri + contor „oameni în cadru”.

## Regulile hackathonului (HACKSTAGE, 12–13 dec 2026) – din hackstage.ai/rules
- **Confirmat de organizatori: NU lucrăm acasă peste noapte, doar cât suntem în locație.** Echipa e selectată în competiție; anexele (inclusiv acordul parental) sunt pregătite; echipamentul personal obișnuit (laptop, telefoane, trepied) nu trebuie declarat.
- **Timp de lucru real: 12 dec 10:00–22:00 (~12 ore).** Locația se închide la 22:00 și se redeschide pe 13 dec la 09:00. Nu se poate dormi acolo și nu se lasă echipamente. Predarea e pe 13 dec, 10:00–11:00. Demo-urile și jurizarea sunt între 11:00 și 13:00.
- Dinainte avem voie doar cu idei, schițe și research preliminar. Fără produs construit dinainte, fără cod scris dinainte. Acest fișier și `PROMPTURI.md` sunt plan.
- Bibliotecile, framework-urile și componentele open-source/publice sunt permise, sub licențele lor (deci și modelele YOLO preantrenate). Modele antrenate de noi dinainte: NU.
- Orice instrument AI e permis, din conturile noastre. **Trebuie declarate** bibliotecile, componentele open-source, seturile de date și instrumentele AI folosite, plus ce părți au fost generate sau asistate de AI → ținem `DISCLOSURE.md` la zi pe parcurs.
- **Nu filmăm oameni fără acordul lor.** În sală, camera live filmează doar echipa (sau persoane care și-au dat acordul). Nu băgăm date personale reale în instrumente AI; în testare folosim clipuri publice licențiate sau filmări cu noi.
- Fără nume, imagini sau mărci ale artiștilor ori ale altor firme fără permisiune: nu folosim logo-urile Beach Please / Nibiru în interfață.
- Hardware-ul (iPhone-uri, trepied) se declară la confirmarea participării.
- Livrabil: link la prototip / repo / prezentare / video demo, pe 13 dec, 10:00–11:00. Repo privat = acces de citire pentru juriu și organizator (conturile nu sunt specificate: întrebăm organizatorii sau facem repo-ul public la predare, codul fiind oricum AGPL).
- **Finaliștii se aleg ÎN TIMPUL zilei de 12 dec** (Art. 5.6): jurații trec pe la echipe și aleg după progres și potențial. De la ~11:30 trebuie să meargă ceva vizibil pe ecran (camera live cu chenare + un contor), iar oricine e la masă spune pitch-ul de 30 de secunde.
- Jurizare: Impact 30%, Funcționalitate 25%, Originalitate 20%, Aplicabilitate 15%, Prezentare 10%. Pitch de 4 minute + 3 minute de întrebări (doar pentru primele 11 echipe selectate).

## Echipa
- **Ștefan:** backend, motorul video și frontend-ul (singurul care lucrează în Claude Code).
- **Flo:** design, brand, UX/UI. Livrează culorile, fonturile, componentele și mockup-urile.
- **Luca** (îl înlocuiește pe Laur din 8 dec): feedback și idei în timp real. Testează ca un utilizator, joacă rolurile din scena live și primește jurații la masă cu pitch-ul de 30 de secunde.

## Ce construim
O singură platformă: camere → YOLO → reguli pe zone → evenimente → 3 ecrane web.

| Modul | Intrare | Ce scoate | Ecran |
|---|---|---|---|
| `toilets` | oameni în zona cozii + linia de servire | oameni la coadă, timp estimat | Fan |
| `booth` | oameni pe culoar / în fața standului / în stand | trecători → opriri → intrări, timp mediu | Sponsor |
| `safety` | poză (keypoints) + zone interzise | alertă de cădere (în zone mai libere), alertă de intrare în zonă | Siguranță |
| `crowd` | oameni într-o zonă cu suprafața cunoscută + mișcarea lor | densitate (oameni/m²), nivel verde/galben/roșu, alertă de agitație | Siguranță + Fan („cât de aglomerat e”) |

Nu facem nimic în plus (fără parcare, fără ieșiri, fără audiență pe artist, fără jocuri), până nu merg toate cele 4.

**Cum ajunge la utilizatori (răspunsul la „e o aplicație?”):** VISUALIZE e un serviciu, nu încă o aplicație de descărcat. Fanii văd datele în aplicația festivalului, printr-un API (`/state`, `/ws`) sau un widget web (`/embed/fan`) pe care aplicația lor îl afișează. Organizatorul și echipa de siguranță au dashboard-ul web `/ops`, iar sponsorii raportul web `/sponsor`. La demo arătăm widget-ul într-un cadru de telefon și o pagină scurtă cu API-ul (`/api`).

## Hardware și surse video
- **Mașina principală:** MacBook Pro M2, 32 GB RAM. Ultralytics rulează pe GPU-ul Apple cu `device="mps"`.
- **Python pe Mac:** `/opt/homebrew/opt/python@3.11/bin/python3.11` (are Ultralytics 8.4.227 și `lap`). `python3` simplu e Python-ul Apple 3.9, fără Ultralytics: venv-ul proiectului se face cu calea de mai sus. Modelele sunt deja descărcate în `~/Downloads/HackStage/models/` (`yolo26s.pt`, `yolo26n.pt`, `yolo26n-pose.pt`, `yolo26n-obb.pt`): se copiază în `models/` din repo, nu se mai descarcă.
- **Camera live:** un iPhone (12 / 14 / 17) conectat prin Continuity Camera, care apare ca webcam pe Mac. Continuity merge cu un singur iPhone o dată.
- **Surse din fișier:** clipurile din `data/` (mulțimea filmată de sus, filmările noastre), rulate în buclă ca și cum ar fi camere.
- Orice sursă e fie index de webcam (`0`, `1`), fie cale de fișier, fie URL RTSP. Codul nu face diferența între ele.

## Arhitectură
```
engine/        Python 3.11 – procesarea video
  sources      citește camera/fișierul, cadre la ~10 fps
  detector     YOLO26 (persoane) + tracking ByteTrack
  pose         YOLO26-pose (doar pentru safety)
  zones        încarcă config/zones/<camera_id>.json, teste punct-în-poligon, treceri de linie
  modules/     toilets, booth, safety, crowd (câte un fișier)
  bus          trimite evenimentele prin WebSocket + păstrează starea curentă
  server       FastAPI: /ws (evenimente), /state (snapshot JSON), /video/<camera_id> (MJPEG cu chenare și zone desenate), /cameras
web/           Next.js (App Router) + Tailwind
  /fan         timp la toalete + cât de aglomerat e la fiecare zonă (și varianta /embed/fan, pentru aplicația festivalului)
  /ops         organizator + siguranță: alerte (cădere, zonă interzisă, mulțime), harta densității
  /sponsor     funnel la stand, timp mediu, grafic pe intervale
  /admin       surse video, editor de zone peste un cadru, sănătatea sistemului
  /api         pagină scurtă care descrie API-ul (endpoint-uri + exemple de evenimente)
  /embed/fan   widget-ul pentru aplicația festivalului (aceleași date ca /fan, fără meniu)
config/
  cameras.json lista camerelor: id, sursă, module active
  zones/       câte un JSON pe cameră (vezi schema)
data/          clipuri de test + ground_truth.json (cifrele numărate de mână)
models/        greutăți: yolo26s.pt, yolo26n.pt, yolo26n-pose.pt, plus eventualele fine-tune
```

## Modele
- Implicit: `yolo26s.pt` (clasa COCO person), `yolo26n-pose.pt` pentru safety.
- **Pose testat live pe 6 dec (camera Mac-ului, ~2–3 m):** `yolo26n-pose.pt` detectează corect omul în picioare, așezat și întins → regula de cădere pe baza scheletului e fezabilă. Clipurile CAVIAR (384×288) sunt prea mici și neclare pentru pose: NU le folosim la căderi; testăm pe filmările noastre și pe camera live.
- **Teste pe cadre, 7 dec:**
  - **Coada filmată din lateral (`pexels_queue_street.mp4`, `yolo26s.pt`, person):** 14 din ~22 de oameni (~65%), din cauza ocluziei. **Camera pentru coadă trebuie pusă sus și în unghi**, nu la nivelul ochilor.
- Fine-tuning doar dacă rămâne timp în ziua hackathonului (pe seturi publice: fallen-person de pe Roboflow, CAUCAFall). Cu ~12 ore de lucru, planul de bază merge pe modelele preantrenate + reguli.
- Procesăm ~10 cadre pe secundă pe fiecare sursă. Dacă se îneacă, coborâm la 5 sau trecem pe modelul `n`.
- Tracker: ByteTrack (inclus în Ultralytics). Unde e util, folosim direct Ultralytics Solutions: ObjectCounter, QueueManagement, TrackZone.

## Schema zonelor (`config/zones/<camera_id>.json`)
Zonele pentru clipurile din `data/` sunt deja desenate în `plan/ZONE.md` (coordonate în pixeli + imagini în `plan/zone/`): se copiază de acolo, nu se mai desenează de la zero.
Coordonatele sunt în pixeli, raportate la rezoluția cadrului notată în fișier.
```json
{
  "camera_id": "cam_live",
  "frame_size": [1920, 1080],
  "module": "toilets",
  "zones": [
    { "id": "Q1", "type": "queue", "polygon": [[100,200],[600,200],[600,700],[100,700]] },
    { "id": "C1", "type": "crowd", "polygon": [[700,200],[1800,200],[1800,1000],[700,1000]], "area_m2": 10.5 }
  ],
  "lines": [
    { "id": "Q1_served", "zone": "Q1", "points": [[300,180],[500,180]], "in_direction": "up" }
  ],
  "params": {}
}
```
Tipuri de zone: `exclude` (oamenii din ea sunt ignorați de toate modulele), `area` (zonă de numărat), `queue` (coadă), `service_line` (linia de servire), `restricted` (zonă interzisă), `corridor` / `front` / `inside` (pentru stand), `crowd` (zonă de mulțime, cu `area_m2`).

## Schema evenimentelor (WebSocket `/ws`)
Toate evenimentele au același înveliș:
```json
{ "type": "metric | alert | status", "module": "crowd", "camera_id": "cam_crowd_test",
  "zone_id": "C1", "ts": 1765540800.12, "data": { } }
```
Exemple de `data`:
- crowd: `{ "people": 41, "area_m2": 8.0, "density": 5.1, "level": "yellow", "agitation": 0.8, "agitated": false }`
- toilets: `{ "people": 9, "served_per_min": 1.8, "est_wait_min": 5 }`
- safety (alert): `{ "kind": "fall | restricted | crowd", "track_id": 42, "confidence": 0.81, "duration_s": 7.4, "snapshot": "data:image/jpeg;base64,..." }`
- booth: `{ "passersby": 312, "stopped": 58, "entered": 21, "stop_rate": 0.19, "enter_rate": 0.36, "avg_dwell_s": 74 }`

`/state` întoarce ultima valoare pentru fiecare (modul, cameră, zonă), ca un ecran nou deschis să aibă date imediat.

## Regulile pe module (pragurile se reglează în `params`)
- **crowd / densitate:** numărarea oamenilor: YOLO cu tiling 2×2 (cadrul împărțit în 4, rezultatele adunate). **Testat pe 8 dec pe `shibuya_crossing.webm` (t=30 s, ~250–300 de oameni): YOLO prinde doar ~87 cu tiling și ~35 fără, adică ~30%.** În mulțimi dense YOLO subnumără mult (oamenii se acoperă), deci cifra arătată e „cel puțin X”. Pentru mulțimi dense există modele făcute special (numărare pe hartă de densitate: DM-Count, CSRNet), de testat pe Mac înainte de 12 dec; dacă nu merg, rămânem pe YOLO și spunem limita la juriu. Zona `crowd` are `area_m2` (suprafața reală, măsurată cu ruleta la scena live; pe clipuri, estimată din repere cunoscute din imagine). Densitate = oameni în zonă / `area_m2`, netezită pe ~3 s. Nivel: verde sub 4/m², galben 4–6/m², roșu peste 6/m² (praguri din literatura de siguranța mulțimilor; în `params`). Densitatea se arată și pe /fan, ca „liber / aglomerat / foarte aglomerat”.
- **crowd / agitație:** în fiecare zonă `crowd`, mișcarea medie a oamenilor: optical flow (OpenCV Farneback, pe zona micșorată la ~320 px, în tonuri de gri), plus cât de împrăștiate sunt direcțiile. Comparăm cu mediana ultimelor ~60 s. Agitație = mișcarea medie > 3× baza și peste un minim absolut, continuu peste ~1,5 s. Alerte: agitație singură → galben („verificați camera”); densitate roșie + agitație în același timp → alertă roșie `kind: crowd` cu captură. Într-o mulțime densă căderea unui om NU se vede (e ascuns); de aceea acolo urmărim densitatea și agitația, iar `fall` rămâne pentru zone mai libere.
- **toilets:** oameni în zona `queue` + treceri pe `service_line` pe minut. Timp estimat = oameni / debit, netezit (medie mobilă). Dacă încă nu avem debit, folosim o valoare implicită din `params`.
- **safety / fall:** un track e „căzut” dacă trunchiul (umeri → șolduri) e aproape orizontal și chenarul e mai lat decât înalt, continuu, peste `fall_seconds` (implicit 7 s), cu mișcare mică. Pauză de alertă pe fiecare track. Așezat, aplecat sau ghemuit NU declanșează alerta. Alerta înseamnă „verificare de către om”, nu diagnostic.
- **safety / restricted:** punctul de jos-centru al chenarului stă în zona `restricted` peste `restricted_seconds` (implicit 1 s) → alertă cu captură.
- **booth:** pe ID-uri unice de track (fără track-urile sub ~1 s; un track nou apărut lângă unul pierdut e același om): trecător = a apărut în `corridor`; oprire = a stat în `front` peste `stop_seconds` (implicit 4 s) cu viteză mică; intrare = a stat în `inside` peste `enter_seconds` (implicit 2 s). Timp mediu = media timpului în `front` + `inside`. Agregare pe intervale de 15 minute.

## Confidențialitate (intră și în pitch)
- Fără recunoaștere facială, fără identificare, fără salvare de video.
- Pe ecranele publice ajung doar cifre agregate. Capturile de la alerte se țin doar în memorie și ajung doar la ecranul de siguranță.
- Opțional: blurarea persoanelor în fluxul MJPEG afișat (Ultralytics Object Blurring).

## Convenții
- Python: venv, `ultralytics`, `fastapi`, `uvicorn`, `opencv-python`, `numpy`, `lap` (cerut de tracking-ul ByteTrack; se instalează dinainte, altfel Ultralytics încearcă să-l descarce la prima rulare). Câte un modul pe fișier, totul pornit din configurare.
- Next.js: App Router, Tailwind, o singură conexiune WebSocket partajată (hook), culorile și fonturile din tokenii lui Flo.
- Orice prag e în `params`, nu scris direct în cod.
- Fiecare modul se poate testa pe un clip din `data/`, comparat cu `ground_truth.json`.
- **Videoclipurile și modelele NU intră în git.** `.gitignore` din primul commit: `data/**/*.mp4`, `data/**/*.mpg`, `data/**/*.webm`, `models/*.pt`, `.venv/`, `node_modules/`, `.next/`. GitHub refuză fișiere peste 100 MB (unele clipuri au peste 250 MB), deci push-ul ar pica. În README scriem de unde se iau clipurile (linkurile din `date/CREDITE_si_LICENTE.md`) și modelele.
- Modelele se iau DOAR din `~/Downloads/HackStage/models/`. În `~/Downloads/HackStage/date/` au rămas copii vechi (`.pt`): nu se copiază în `data/`.
- Commit des. Înainte de demo: tag `demo-ready`.

## Ordinea de lucru și ce tăiem
0. **Până la 11:30: ceva vizibil.** `cam_queue_many` (clip, la viteză reală) → YOLO persoane + tracking → MJPEG cu chenare și ID-uri și un contor de oameni, afișat într-o pagină simplă. E ce văd jurații dacă trec devreme.
1. Motorul complet (zone, evenimente, WebSocket, /state).
2. `booth` + `toilets` (aceeași logică de oameni în zone).
3. Scheletul web + ecranele /fan și /sponsor.
4. `crowd`: întâi densitatea, apoi agitația; widget-ul `/embed/fan`.
5. `safety` (restricted, apoi fall) + /ops.
6. Calibrarea, pagina `/api`, butoanele de repornire a clipurilor (pentru prezentare). Editorul de zone din `/admin` doar dacă rămâne timp (zonele se desenează cu `engine/tools/draw_zones.py`).

Dacă nu ajunge timpul, tăiem în ordine: agitația → `fall` (păstrăm `restricted`). Nu se taie: `toilets`, `booth`, `restricted`, densitatea.

Plan pe ore (12 dec): 10–11:30 camera live cu chenare + contor, vizibil pe ecran · 11:30–12 scena live montată la masă (benzi, masă, trepied) și zonele ei desenate; motorul complet + web pe date false în paralel · 12–15 booth + toilets + ecranele /fan și /sponsor · 15–17 crowd (densitate, apoi agitație) + widget-ul /embed/fan · 17–19 safety (restricted, apoi fall) + /ops · 19–20:30 calibrare + pagina /api · 20:30–22 înghețat codul, repo urcat, clipurile de backup înregistrate cu scena și trepiedul exact ca la demo. 13 dec: 09–10 ultimele reglaje + repetiție, 10–11 predare.

## Demo
> **Depășit pe 12 dec:** fără demo live. Vezi „Schimbare 12 dec” de sus; secțiunile de mai jos despre iPhone, scena live și checklist-ul ei rămân doar ca istoric.

- **Live (iPhone pe trepied, sus):** coadă, stand (o masă), zona interzisă, cădere jucată, apoi agitația (toată echipa stă în zona mulțimii, apoi fuge brusc în direcții diferite).
- **Din fișier:** densitatea mulțimii, pe `data/linie/shibuya_crossing.webm` (secundele ~25–50; la ~20 s clipul are o tranziție între două cadre suprapuse, de evitat), prezentată ca „camera de deasupra scenei”. NU pe `pexels_crosswalk_top_busy.mp4`: are doar ~15 oameni, iar filmat drept de sus YOLO pune chenare pe umbre. Cu 3 oameni nu se poate arăta o mulțime live.
- **Integrarea:** widget-ul `/embed/fan` arătat într-un cadru de telefon, ca într-o aplicație de festival, plus pagina `/api`.
- **Backup:** fiecare sursă live poate fi comutată din `/admin` pe un clip înregistrat.

### Scena live (o singură cameră, totul în același cadru) — schița în `plan/zone/scena_live.png`
- Suprafață ~3,5 m lățime × 3 m adâncime. iPhone-ul pe trepied la ~2 m înălțime, la ~2 m în fața scenei, înclinat în jos; tot corpul unui om (cu picioare) trebuie să intre în cadru oriunde în scenă. Înainte de toate: verificat cu camera că încap toate zonele.
- **Stânga: coada la toalete.** Culoar din bandă adezivă (~0,7 × 2,2 m), un scaun pe post de „ușă” la capăt = `service_line`.
- **Fundal, centru: standul.** O masă = `inside` (lângă/în spatele mesei), o fâșie de ~0,8 m în fața mesei = `front`, culoarul de trecere din fața ei = `corridor`.
- **Dreapta: zona interzisă.** Dreptunghi din bandă adezivă de altă culoare = `restricted`.
- **Față, centru: locul căderii**, la ~3 m de cameră, unde Luca se întinde ~10 s.
- **Toată scena = zona `crowd`** pentru agitație (`area_m2` = ~10,5 m², măsurat). La final, toți trei stau în mijloc, apoi fug brusc în direcții diferite.
- **Mutarea pe scenă:** măsurăm acum înălțimea trepiedului și distanțele, punem semne cu bandă. Pe scenă refacem aceeași așezare, apoi verificăm în /admin că zonele cad pe benzi. Dacă nu se potrivesc în 30 de secunde, comutăm pe clipul înregistrat aseară și continuăm.
- iPhone-ul se leagă de Mac prin cablu (Continuity Camera merge și pe cablu): aparatele care nu sunt laptopuri nu se leagă la rețeaua sălii fără aprobare (Art. 5.8).

### Checklist pentru 12 dec
- Anexa 3 (acordul parental pentru membrul de 17 ani) printată, arătată la intrare; plecarea lui la 22:00 doar cum scrie în secțiunea E.
- Codul QR al echipei e unul singur și îl are căpitanul.
- Bandă adezivă în 2 culori, ruletă, trepied, cablu iPhone–Mac, încărcătoare, prelungitor, hotspot.
- Fără numele sau logo-ul Beach Please / Nibiru pe slide-uri și în aplicație (Art. 9.1). Imaginile sau logo-ul făcute cu AI se marchează ca atare (Art. 9.2) și intră în `DISCLOSURE.md`.
- Dacă arătăm clipurile CAVIAR pe ecran: credit „CAVIAR, University of Edinburgh, CC BY-SA” lângă ele.

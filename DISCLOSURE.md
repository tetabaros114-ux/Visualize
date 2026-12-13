# Declarație: componente, date și AI (cerută de regulamentul HACKSTAGE)

Se completează pe parcursul hackathonului.

## Biblioteci și componente open-source
- Ultralytics YOLO26 (detect, pose) + Ultralytics Solutions – licență AGPL-3.0
- ByteTrack (prin Ultralytics)
- FastAPI, Uvicorn, OpenCV (inclusiv optical flow Farneback), NumPy, lap
- Next.js, React, Tailwind CSS
- cloudflared (clientul Cloudflare Tunnel, Apache-2.0): link-ul public temporar spre demo (quick tunnel)
- FFmpeg (cu libx264): codarea video-urilor înregistrate pentru versiunea „replay” (`engine/tools/record_replay.py`)
- Netlify (găzduire) și Netlify CLI: versiunea „replay” a site-ului, statică, pentru prezentare
- (de completat)

## Modele preantrenate
- yolo26s.pt, yolo26n.pt, yolo26n-pose.pt (Ultralytics, antrenate pe COCO); `yolo26n-pose.pt` e folosit din 13 dec la alerta de cădere
- yolo26m.pt (Ultralytics, antrenat pe COCO, AGPL-3.0): descărcat pe 12 dec prin Ultralytics; folosit la numărarea oamenilor care așteaptă, pe filmarea brută (`cam_queue_real`)

## Seturi de date și clipuri folosite pentru test/calibrare
- Pexels (licența Pexels): vezi data/CREDITE_si_LICENTE.md
- Intel IoT DevKit sample-videos (CC BY 4.0)
- Wikimedia Commons: Wikimania 2026 queue, Shibuya Crossing (CC BY-SA 4.0)
- CAVIAR, University of Edinburgh (CC BY-SA)
- CAUCAFall, Mendeley Data (CC BY 4.0) – dacă e folosit
- Roboflow Universe: fallen-person-uhif8 (CC BY 4.0) – dacă e folosit
- `data/sintetic/fall_no_plaza` și `data/sintetic/crowd_surge`: tot clipuri sintetice 3D ale echipei, cu adevărul lor pe cadru. `fall_no_plaza` a fost convertit pe 13 dec din `.mkv` în `.mp4` fără recodare; `crowd_surge` a fost randat pe 13 dec (Blender 5.3.1, pe Mac) din fișierul `.blend` al echipei.
- `data/sintetic/` (toilets_queue_few, toilets_queue_many, booth_busy, fall_yes_plaza, restricted_backstage): clipuri sintetice 3D, făcute de echipă înainte de eveniment, doar ca date de test, randate în Blender [Ștefan completează unealta]; conținut generat cu AI, marcat ca atare (Art. 9.2). Vin cu cifrele corecte pe cadru (`ground_truth_per_frame.json`, `events.csv`).
- `data/coada/laziz_demo.mp4` (50 s tăiate din filmarea brută, fără sunet și fără metadate): filmare proprie, coadă reală la un local, cu acordul managerului și al clienților, filmată din spate. Din 12 dec oamenii apar implicit NEBLURAȚI în fluxul afișat; interfața are un comutator „Blur” (blur puternic pe capete + blur ușor pe tot cadrul). [Ștefan: verifică formularea. Textul de dinainte spunea „fețele nu sunt păstrate, oamenii sunt blurați în afișare”, ceea ce nu mai e adevărat cu blurul oprit implicit.]

## Instrumente AI
- Claude Code (Anthropic): asistent de programare pentru engine și web
- Claude (Anthropic): research, plan, specificație, prompturi (înainte de eveniment)
- 12 dec, 10:00: structura repo-ului, .gitignore, venv-ul, scriptul engine/check_mps.py, config/cameras.json, config/zones/cam_booth_test.json (coordonate copiate din plan/ZONE.md) și scheletul Next.js (create-next-app) au fost generate cu Claude Code.
- 12 dec: `engine/tools/convert_blender_zones.py` (conversia zonelor clipurilor sintetice) și `engine/tools/draw_zones.py` (desenarea zonelor) au fost generate cu Claude Code.
- 12 dec: engine-ul (`engine/config.py`, `sources.py`, `detector.py`, `bus.py`, `pipeline.py`, `server.py`) și pagina web (`web/app/page.tsx`, `web/lib/engine.ts`) au fost generate cu Claude Code.
- 12 dec: pagina de desenat zone (`web/app/tools/zones/`) și endpoint-urile `/frame`, `/zones` din engine au fost generate cu Claude Code.
- 12 dec: motorul complet (`engine/geometry.py`, `tracks.py`, `modules/base.py`, `modules/debug.py`, `Processor` din `pipeline.py`), `engine/tools/run_clip.py` și `engine/tests/test_core.py` au fost generate cu Claude Code.
- 12 dec: modulul `engine/modules/toilets.py` și `engine/tools/eval_toilets.py` au fost generate cu Claude Code.
- 12 dec: modulul `engine/modules/booth.py` și `engine/tools/eval_booth.py` au fost generate cu Claude Code.
- 12 dec: scheletul web (`web/app/(screens)/`, `/fan`, `/embed/fan`, `/sponsor`, `web/components/`) a fost generat cu Claude Code, după brief-ul de design și kitul de brand al lui Flo.
- 12 dec: zonele `exclude`, blurul pe capete (`blur_heads` în `engine/pipeline.py`) și pagina `/tools/blur` au fost generate cu Claude Code. Filmarea reală a fost prelucrată local (YOLO pe Mac). Claude Code a văzut din ea două foi de contact cu miniaturi (la alegerea segmentelor) și câteva cadre blurate (la verificarea blurului); restul lucrului a fost pe cifre (chenare, treceri, numărători).
- 12 dec: comutatorul „Blur” (`GET/POST /blur`, `web/components/BlurToggle.tsx`) a fost generat cu Claude Code.
- 12 dec: comparația cu numărătoarea de mână a lui Luca (`data/ground_truth.json`, `data/coada/*.csv`): cifrele de mână sunt ale lui Luca; rularea, tabelul și opțiunile noi din `eval_toilets` au fost făcute cu Claude Code.
- 12 dec: modulul `crowd` (densitate), detectorul pe bucăți (`TiledPersonDetector`), calibrarea solului și suprafața zonei pentru `cam_crowd` (măsurate de Claude Code pe cadre din clipul public Shibuya Crossing, Wikimedia Commons, CC BY-SA 4.0), `engine/tools/eval_crowd.py`, ecranul `/ops` și densitatea din `/fan` au fost generate cu Claude Code. Zona `C1` e o propunere a lui Claude Code, de verificat de Ștefan.
- 12 dec: pagina de start și bara RoleBar au fost generate cu Claude Code.
- 12 dec: `engine/tools/exp_queue_count.py` (experimentul cu variantele de numărare a oamenilor la coadă, comparate cu numărătoarea de mână a lui Luca) și memoria scurtă din `engine/modules/toilets.py` (`people_memory_s`) au fost generate cu Claude Code.
- 12 dec: verificarea de securitate a fost făcută cu Claude Code: capturile alertelor scoase din `/state` și `/ws` (`engine/bus.py`), uneltele limitate la calculatorul local și `/ops/capture` (`engine/server.py`), `web/proxy.ts`, `engine/tests/test_security.py` și completările din `.gitignore`.
- 12 dec: link-ul public pentru juriu a fost făcut cu Claude Code: rewrite-urile spre engine și `allowedDevOrigins` (`web/next.config.ts`), regulile pentru tunel (`web/proxy.ts`), citirea `/state` când WebSocket-ul nu trece (`web/lib/engine.ts`) și `web/components/LocalOnly.tsx`.
- 12 dec: versiunea „replay” a fost făcută cu Claude Code: `engine/tools/record_replay.py` (înregistrarea), `web/lib/replay.ts` și `web/components/VideoTile.tsx` (redarea), `web/scripts/build-replay.sh` (build-ul static). Datele din replay sunt înregistrate din engine-ul nostru, nu generate.
- 12 dec: datele pentru platforma organizatorului au fost făcute cu Claude Code: istoricul pe minut (`engine/history.py`), ciclul de viață al alertelor (`engine/alerts.py`), starea sistemului (`engine/system.py`), endpoint-urile lor din `engine/server.py`, testele (`engine/tests/test_data.py`), `replayGet` / `replayPost` din `web/lib/replay.ts` și documentul `design/flo_v3/DATE_ENGINE.md`.
- 12 dec: regula de zonă interzisă a fost făcută cu Claude Code: modulul `engine/modules/safety.py` (fără `fall`), evaluarea `engine/tools/eval_safety.py`, testele `engine/tests/test_safety.py`, alerta ținută pe zonă și cadrul de la intrare (`engine/alerts.py`, `GET /alerts/{id}/snapshot`), fluxul fără chenare (`/video/{id}?overlay=0`, `engine/pipeline.py`) și blocarea `/ops/camere` prin tunel (`web/proxy.ts`).
- 12 dec: partea de engine a modului LIVE de pe site-ul public a fost făcută cu Claude Code: mesajele pe cadru de pe `/ws?frames=1` (`engine/bus.py`, `engine/pipeline.py`), regulile de tunel, CORS și limita de 10 schimbări de stare pe minut (`engine/server.py`), păstrarea istoricului peste repornire (`engine/history.py`), `scripts/public_live.sh` (tunelul Cloudflare și adresa din `/live.json`), `engine/tools/export_clips.py` (clipurile sursă recodate cu ffmpeg; cel de la Laziz e publicat cu blur) și testele `engine/tests/test_live.py`. Tunelul e făcut cu `cloudflared` (Cloudflare, Apache-2.0).
- 13 dec, peste noapte (la cererea lui Ștefan; Claude Code a lucrat singur, pe Mac): evaluarea tuturor scenariilor cu „adevăr” pentru pagina „Cazuri de utilizare” (`engine/tools/eval_all.py`, `data/evals/*.json`, video-urile adnotate din `web/public/cazuri/`), renunțarea la coadă (`engine/modules/toilets.py`), alerta de cădere din pose, cu „asistat” (`engine/modules/safety.py`, `PoseEstimator` în `engine/detector.py`), valul în mulțime din flux optic și densitatea pe jumătăți (`engine/modules/crowd.py`, `tile_roi` în `engine/detector.py`), camerele `cam_fall_no` și `cam_surge` cu zonele lor, testele `engine/tests/test_cases.py` și secțiunea 8 din `design/flo_v3/DATE_ENGINE.md` au fost generate cu Claude Code. Pragurile (3 s la cădere, 5 s la renunțare, viteza de la care e „val”) au fost cerute de Ștefan sau calibrate de Claude Code pe clipurile sintetice; cifrele din `data/evals/` sunt măsurate de engine față de adevărul clipurilor, nu scrise de mână. Tot atunci, cazul 8 (`real_footage`): filmarea proprie de la local (cu acordul localului; numărătoarea de mână e a lui Luca) și clipul intersecției (Basile Morin, Wikimedia Commons, CC BY-SA 4.0) trec prin același engine; video-ul adnotat are blurul engine-ului pe partea cu oameni reali, verificat automat pe cifre (nimeni, nici Claude Code, nu s-a uitat la cadrele cu oameni reali).
- (de completat pe parcurs)

## Filmări cu oameni
- Doar membrii echipei sau persoane care și-au dat acordul. Fără recunoaștere facială, fără salvare de video.

## Brand și fonturi
- Logo-ul, iconul și paleta VISUALIZE: făcute de Flo (echipă), din kitul „Brand Identity Visualize”, copiate în `web/public/brand/`. [Flo completează dacă a folosit unelte AI pentru logo; dacă da, se marchează ca generat cu AI, Art. 9.2.]
- Fontul Outfit (SIL Open Font License 1.1), în `web/app/fonts/outfit/` (licența în `OFL.txt`).
- Culorile de stare (Mint Green, Warm Yellow, Coral Red, gri): de la Flo. Variantele închise pentru text pe fundal deschis (`*-ink`) sunt calculate în cod pentru contrast ≥ 4,5:1.

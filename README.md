# VISUALIZE

**Demo:** https://visualize-demo.netlify.app

VISUALIZE transformă camerele de la un festival în cifre live: cât se așteaptă la cozi, cât de aglomerat e la scenă, câți oameni se opresc la standuri și cine intră într-o zonă interzisă. Cifrele ajung la fani (în aplicația festivalului), la echipa de organizare și la sponsori, fără recunoaștere facială și fără video salvat.

**Echipa:** Ștefan (motorul video, backend și frontend) · Flo (design, brand, UX/UI) · Luca (testare, feedback, pitch)

**Ce am folosit (biblioteci, date, instrumente AI) și ce e generat cu AI:** [DISCLOSURE.md](DISCLOSURE.md)

## Rulare locală (engine + web)

```bash
# 1. engine (Python 3.11), o singură dată:
python3.11 -m venv engine/.venv
engine/.venv/bin/pip install -r engine/requirements.txt
engine/.venv/bin/python engine/check_mps.py        # pe Mac: verifică GPU-ul Apple (mps)

# 2. engine, din rădăcina repo-ului, pe http://localhost:8000
VIS_CAMERAS=cam_queue_many,cam_booth,cam_crowd,cam_restricted \
  engine/.venv/bin/uvicorn engine.server:app --host 127.0.0.1 --port 8000

# 3. web, pe http://localhost:3000 (/, /ops, /sponsor, /fan, /ajutor, /embed/fan)
cd web && npm install && npm run dev
```

Înainte de pasul 2 trebuie puse clipurile și modelele, care nu sunt în git (vezi mai jos). Fără engine, se poate rula varianta înregistrată, aceeași ca pe Netlify: `cd web && npm install && bash scripts/build-replay.sh && npx serve out-replay -l 3100`. Cifrele merg, dar video-urile înregistrate nu sunt în git.

Arhitectura: camere → YOLO26 + ByteTrack → reguli pe zone (`engine/modules/`: `toilets`, `booth`, `crowd`, `safety`) → evenimente pe `/ws` și `/state` → ecranele web. Detalii complete: `CLAUDE.md`. Cod sub AGPL-3.0 (Ultralytics).

## Ce nu e în git
- **Clipurile** (`data/**/*.mp4|mpg|webm`): sursele și licențele sunt în `data/CREDITE_si_LICENTE.md`; se pun în `data/<subfolder>/` cu aceleași nume. Filmarea proprie cu coada reală de la un local (făcută cu acordul localului) nu e publică.
- **Modelele** (`models/*.pt`): `yolo26s.pt`, `yolo26n.pt`, `yolo26n-pose.pt`, modelele preantrenate Ultralytics (https://docs.ultralytics.com/models/yolo26/).

## Detalii pentru dezvoltare
```bash
# alte camere: VIS_CAMERAS=cam_queue_many,cam_booth  (sau VIS_CAMERAS=demo pentru toate din demo)
```

Engine: `GET /cameras`, `POST /cameras/{id}/restart`, `GET /video/{id}` (MJPEG), `GET /state`, `WS /ws`, `GET /history`, `GET /alerts`, `GET /system`.
Zonele: pagina http://localhost:3000/tools/zones?camera=<camera_id>&t=<secunda>.
Test pe clip (fără ceas): `engine/.venv/bin/python -m engine.tools.run_clip cam_queue_many`. Teste: `engine/.venv/bin/python -m engine.tests.test_core`.

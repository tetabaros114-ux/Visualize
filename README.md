# VISUALIZE

Camere → YOLO26 → reguli pe zone → evenimente → ecrane web (`/fan`, `/ops`, `/sponsor`, `/admin`, `/api`, `/embed/fan`).
Detalii: `CLAUDE.md`. Declarația pentru juriu: `DISCLOSURE.md`. Cod sub AGPL-3.0 (Ultralytics).

## Ce nu e în git
- **Clipurile** (`data/**/*.mp4|mpg|webm`): sursele și licențele sunt în `data/CREDITE_si_LICENTE.md`; se pun în `data/<subfolder>/` cu aceleași nume.
- **Modelele** (`models/*.pt`): `yolo26s.pt`, `yolo26n.pt`, `yolo26n-pose.pt`, modelele preantrenate Ultralytics (https://docs.ultralytics.com/models/yolo26/).

## Pornire
```bash
# engine (Python 3.11, NU python3 de sistem); o singură dată:
/opt/homebrew/opt/python@3.11/bin/python3.11 -m venv engine/.venv
engine/.venv/bin/pip install -r engine/requirements.txt
engine/.venv/bin/python engine/check_mps.py

# engine: din rădăcina repo-ului, pe http://localhost:8000
engine/.venv/bin/uvicorn engine.server:app --host 0.0.0.0 --port 8000
# alte camere: VIS_CAMERAS=cam_queue_many,cam_booth  (sau VIS_CAMERAS=demo pentru toate din demo)

# web: http://localhost:3000
cd web && npm install && npm run dev
```

Engine: `GET /cameras`, `POST /cameras/{id}/restart`, `GET /video/{id}` (MJPEG), `GET /state`, `WS /ws`.
Zonele: pagina http://localhost:3000/tools/zones?camera=<camera_id>&t=<secunda>.
Test pe clip (fără ceas): `engine/.venv/bin/python -m engine.tools.run_clip cam_queue_many`. Teste: `engine/.venv/bin/python -m engine.tests.test_core`.

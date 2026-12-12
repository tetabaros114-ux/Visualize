# VISUALIZE

Camere → YOLO26 → reguli pe zone → evenimente → ecrane web (`/fan`, `/ops`, `/sponsor`, `/admin`, `/api`, `/embed/fan`).
Detalii: `CLAUDE.md`. Declarația pentru juriu: `DISCLOSURE.md`. Cod sub AGPL-3.0 (Ultralytics).

## Ce nu e în git
- **Clipurile** (`data/**/*.mp4|mpg|webm`): sursele și licențele sunt în `data/CREDITE_si_LICENTE.md`; se pun în `data/<subfolder>/` cu aceleași nume.
- **Modelele** (`models/*.pt`): `yolo26s.pt`, `yolo26n.pt`, `yolo26n-pose.pt`, modelele preantrenate Ultralytics (https://docs.ultralytics.com/models/yolo26/).

## Pornire
```bash
# engine (Python 3.11, NU python3 de sistem)
/opt/homebrew/opt/python@3.11/bin/python3.11 -m venv engine/.venv
engine/.venv/bin/pip install -r engine/requirements.txt
engine/.venv/bin/python engine/check_mps.py

# web
cd web && npm install && npm run dev   # http://localhost:3000
```

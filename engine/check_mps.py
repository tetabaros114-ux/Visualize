"""Verifică dacă PyTorch vede GPU-ul Apple (MPS) și dacă YOLO rulează pe el.

Rulare (din rădăcina repo-ului):  engine/.venv/bin/python engine/check_mps.py
"""
import sys
import time
from pathlib import Path

import torch

ROOT = Path(__file__).resolve().parent.parent

print(f"Python      {sys.version.split()[0]}  ({sys.executable})")
print(f"PyTorch     {torch.__version__}")
print(f"MPS built   {torch.backends.mps.is_built()}")
print(f"MPS ok      {torch.backends.mps.is_available()}")

if not torch.backends.mps.is_available():
    print("\nMPS NU e disponibil: YOLO va rula pe CPU (mult mai încet).")
    sys.exit(1)

x = torch.rand(2048, 2048, device="mps")
t = time.perf_counter()
for _ in range(10):
    y = x @ x
torch.mps.synchronize()
print(f"matmul MPS  {(time.perf_counter() - t) * 100:.1f} ms / op")

try:
    import numpy as np
    from ultralytics import YOLO

    model = YOLO(str(ROOT / "models" / "yolo26s.pt"))
    frame = np.zeros((720, 1280, 3), dtype=np.uint8)
    model.predict(frame, device="mps", verbose=False)  # încălzire
    t = time.perf_counter()
    for _ in range(10):
        model.predict(frame, device="mps", classes=[0], verbose=False)
    dt = (time.perf_counter() - t) / 10
    print(f"YOLO26s MPS {dt * 1000:.0f} ms / cadru 1280x720  (~{1 / dt:.0f} fps)")
except Exception as e:  # noqa: BLE001
    print(f"YOLO pe MPS a eșuat: {e}")
    sys.exit(1)

print("\nOK: PyTorch vede MPS.")

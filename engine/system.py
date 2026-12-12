"""Starea sistemului, pentru platforma organizatorului (design/flo_v3): câte camere merg din câte,
cadrele pe secundă reale ale fiecăreia și încărcarea procesării.

Aditiv: doar citește ce măsoară deja fiecare cameră (`proc_fps`) și ținta ei din configurare.
  load_pct (pe cameră) = cadre/s reale ÷ cadre/s țintă, în procente (cel mult 100)
  load_pct (total)     = media pe camerele care merg; null dacă nu merge niciuna
"""
import time


def system_status(rows: list[dict], now: float | None = None) -> dict:
    """`rows`: câte un dict pe camera pornită de engine, cu id, name, public_name, running, error,
    fps (real), fps_target, people."""
    cams = []
    for r in rows:
        ok = bool(r.get("running")) and not r.get("error")
        fps, target = float(r.get("fps") or 0.0), float(r.get("fps_target") or 0.0)
        load = min(100, round(100 * fps / target)) if ok and target > 0 else None
        cams.append({"id": r["id"], "name": r.get("name"), "public_name": r.get("public_name"),
                     "running": ok, "error": r.get("error"), "fps": round(fps, 1) if ok else 0.0,
                     "fps_target": target, "load_pct": load, "people": r.get("people")})
    loads = [c["load_pct"] for c in cams if c["load_pct"] is not None]
    return {"ts": round(time.time() if now is None else now, 2),
            "cameras_total": len(cams), "cameras_running": sum(c["running"] for c in cams),
            "load_pct": round(sum(loads) / len(loads)) if loads else None, "cameras": cams}

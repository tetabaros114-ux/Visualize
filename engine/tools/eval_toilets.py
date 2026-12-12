"""Compară modulul toilets cu cifrele corecte ale clipurilor sintetice (și raportează cam_queue_demo).

    engine/.venv/bin/python -m engine.tools.eval_toilets [--spacing 0.6]

Comparație cu o listă numărată de mână (de ex. Luca), pe un interval din clip:
    engine/.venv/bin/python -m engine.tools.eval_toilets --cameras cam_queue_real \
        --start 620 --end 825 --extra 10 --truth data/coada/plecari_luca.csv [--tol 3] \
        --truth-people data/coada/oameni_luca.csv [--dump rezultat.json] --param count_departures=true
    (fișierul de zone al lui cam_queue_real are count_departures false: pentru evaluare se pornește din --param)
`--truth`: un CSV / text cu câte o plecare pe rând, momentul în secunde din clip (prima coloană;
merge și m:ss). Potrivire în ordine, cu toleranța `--tol` secunde.
"""
import argparse
import csv
import json
from pathlib import Path

import numpy as np

from ..config import ROOT
from .run_clip import run

GT = {
    "cam_queue_few": ("data/sintetic/toilets_queue_few", "people_in_queue_lane"),
    "cam_queue_many": ("data/sintetic/toilets_queue_many", "waiting_in_queue"),
}


def gt_people(folder, col):
    rows = list(csv.DictReader(open(ROOT / folder / "queue_count_per_frame.csv")))
    t = np.array([float(r["time_s"]) for r in rows])
    n = np.array([int(r[col]) for r in rows])
    return t, n


def gt_departures(folder):
    out = []
    for r in csv.DictReader(open(ROOT / folder / "events.csv")):
        ev = r.get("event", "")
        if "crosses the service line" in ev:
            out.append(float(r["time_s"]))
    return out


def read_truth(path):
    out = []
    for line in open(path, encoding="utf-8"):
        cell = line.strip().split(",")[0].strip()
        if not cell or cell.startswith("#"):
            continue
        try:
            if ":" in cell:
                parts = [float(x) for x in cell.split(":")]
                v = 0.0
                for x in parts:
                    v = v * 60 + x
                out.append(v)
            else:
                out.append(float(cell))
        except ValueError:  # antet
            continue
    return sorted(out)


def compare(truth, found, tol, end=None):
    """Potrivire lacomă în ordinea timpului: fiecare plecare corectă cu cea mai apropiată găsită, în ±tol s."""
    found = sorted(found)
    used, hits, missed = set(), [], []
    for t in truth:
        cands = [(abs(f - t), i) for i, f in enumerate(found) if i not in used and abs(f - t) <= tol]
        if cands:
            _, i = min(cands)
            used.add(i)
            hits.append((t, found[i]))
        else:
            missed.append(t)
    extra = [f for i, f in enumerate(found) if i not in used]
    print(f"  față de lista numărată de mână ({len(truth)} plecări, toleranță ±{tol:g} s):")
    print(f"    potrivite: {len(hits)}   ratate: {len(missed)}   în plus (false): {len(extra)}")
    if missed:
        print(f"    ratate la: {missed}")
    if extra:
        print(f"    în plus la: {extra}")
    if end is not None:
        late = [t for t in truth if t > end - 5]
        if late:
            print(f"    atenție: {len(late)} plecări în ultimele 5 s ale intervalului nu pot fi confirmate (depart_hold_s)")
    return {"truth": len(truth), "matched": hits, "missed": missed, "extra": extra, "tol_s": tol}


def compare_people(path, t, yolo, shown, at_least):
    """Oamenii care așteaptă: numărătoarea de mână pe intervale față de YOLO și de cifra afișată (mediane)."""
    rows = []
    print("  oameni care așteaptă (interval: numărat de mână | YOLO median | afișat median):")
    for line in open(path, encoding="utf-8"):
        c = [x.strip() for x in line.split(",")]
        try:
            lo, hi, n = float(c[0]), float(c[1]), int(c[2])
        except (ValueError, IndexError):
            continue
        m = (t >= lo - 0.5) & (t <= hi + 0.5)
        if not m.any():
            continue
        y, s = float(np.median(yolo[m])), float(np.median(shown[m]))
        rows.append({"from": lo, "to": hi, "hand": n, "yolo": y, "shown": s})
        print(f"    {lo:.0f}–{hi:.0f} s: {n} | {y:.0f} | {'cel puțin ' if at_least else ''}{s:.0f}   ({y / n:.0%} din cei numărați)")
    if rows:
        tot = sum(r["yolo"] for r in rows) / sum(r["hand"] for r in rows)
        print(f"    în medie YOLO vede {tot:.0%} din oamenii numărați de mână")
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spacing", type=float)
    ap.add_argument("--cameras", default="cam_queue_few,cam_queue_many,cam_queue_demo")
    ap.add_argument("--start", type=float)
    ap.add_argument("--end", type=float)
    ap.add_argument("--truth")
    ap.add_argument("--tol", type=float, default=3.0)
    ap.add_argument("--truth-people", help="CSV: de_la_s,pana_la_s,oameni (numărați de mână)")
    ap.add_argument("--extra", type=float, default=0.0,
                    help="secunde procesate după --end, ca plecările de la capăt să apuce confirmarea")
    ap.add_argument("--dump", help="scrie rezultatul (plecări, oameni pe timp) într-un JSON")
    ap.add_argument("--param", action="append", default=[], metavar="cheie=valoare",
                    help="suprascrie un param din fișierul de zone (de ex. --param depart_hold_s=8)")
    a = ap.parse_args()
    import engine.pipeline as P

    over = {"spacing_m": a.spacing} if a.spacing else {}
    for kv in a.param:
        k, v = kv.split("=", 1)
        over[k] = json.loads(v.lower()) if v.lower() in ("true", "false", "null") or v.replace(".", "", 1).isdigit() else v
    if over:  # suprascrie parametri pentru test
        orig = P.ZoneSet.from_dict

        def patched(d, cid=""):
            zs = orig(d, cid)
            zs.params = {**zs.params, **over}
            return zs
        P.ZoneSet.from_dict = staticmethod(patched)
        print("parametri suprascriși:", over)

    deps_log, dups_log = [], []
    orig_depart = None
    from ..modules import toilets as T
    orig_depart = T.ToiletsModule._depart

    def spy(self, q, pid, t, *a):
        before = q.served_total
        r = orig_depart(self, q, pid, t, *a)
        if q.served_total > before:
            deps_log.append((self.camera_id, round(t, 1)))
        else:
            dups_log.append((self.camera_id, round(t, 1)))
        return r
    T.ToiletsModule._depart = spy

    for cam in a.cameras.split(","):
        r = run(cam, start=a.start, end=(a.end + a.extra) if a.end is not None else None)
        ev = [e for e in r["events"] if e["module"] == "toilets"]
        if not ev:
            print(cam, "fără evenimente toilets")
            continue
        t = np.array([e["t"] for e in ev])
        shown = np.array([e["data"]["people"] for e in ev])
        yolo = np.array([e["data"]["people_yolo"] for e in ev])
        blen = np.array([e["data"]["people_by_length"] if e["data"]["people_by_length"] is not None else -1 for e in ev])
        last = ev[-1]["data"]
        deps = [d for c, d in deps_log if c == cam]
        dups = [d for c, d in dups_log if c == cam]
        if a.end is not None and a.extra:  # ce e după interval (+ toleranță) nu se punctează
            deps = [d for d in deps if d <= a.end + a.tol]
            dups = [d for d in dups if d <= a.end + a.tol]
        print(f"\n== {cam}  ({r['seconds']:.0f} s, {r['frames']} cadre)")
        if cam in GT:
            folder, col = GT[cam]
            gt_t, gt_n = gt_people(folder, col)
            g = np.interp(t, gt_t, gt_n)
            m = t >= 1.5  # prima secundă: încă nu e nimeni confirmat
            def err(x):
                return f"median {np.median(x[m]):.0f}, eroare medie {np.mean(np.abs(x[m] - g[m])):.1f}"
            print(f"  oameni la coadă  corect: median {np.median(g[m]):.0f} ({g[m].min():.0f}–{g[m].max():.0f})")
            print(f"                   YOLO: {err(yolo)}")
            if (blen >= 0).any():
                print(f"                   după lungime: {err(np.where(blen >= 0, blen, 0))}")
            print(f"                   afișat (max, netezit): {err(shown)}")
            gd = gt_departures(folder)
            print(f"  plecări  corect: {len(gd)} la {gd}")
            print(f"           engine: {len(deps)} la {deps}; dubluri eliminate: {dups}")
        else:
            print(f"  oameni la coadă  YOLO median {np.median(yolo):.0f} ({yolo.min()}–{yolo.max()}), afișat "
                  f"{'cel puțin ' if last['at_least'] else ''}{np.median(shown):.0f}")
            print(f"  plecări engine: {len(deps)} la {deps}; dubluri eliminate: {dups}")
        result = {"camera": cam, "start": a.start, "end": a.end, "departures": deps, "duplicates": dups}
        if a.truth:
            result["vs_truth"] = compare(read_truth(a.truth), deps, a.tol, None if a.extra >= 5 else a.end)
        if a.truth_people:
            result["people"] = compare_people(a.truth_people, t, yolo, shown, last["at_least"])
        if a.dump:
            result["series"] = [[float(x), int(y), int(z)] for x, y, z in zip(t, yolo, shown)]
            Path(a.dump).write_text(json.dumps(result, ensure_ascii=False, indent=1))
        print(f"  ultimul eveniment: {json.dumps(last, ensure_ascii=False)}")


if __name__ == "__main__":
    main()

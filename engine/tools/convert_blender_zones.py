"""Convertește zones.json din clipurile Blender (data/sintetic/*) în schema noastră
(config/zones/<camera_id>.json). Coordonatele în pixeli se copiază exact din `image_px`;
coordonatele în metri (`world_xy_m`) se păstrează lângă ele, pentru calibrare.

Rulare din rădăcina repo-ului:  engine/.venv/bin/python engine/tools/convert_blender_zones.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "sintetic"
DST = ROOT / "config" / "zones"


def zone(zid, ztype, block, **extra):
    z = {"id": zid, "type": ztype, "polygon": block["image_px"], "world_xy_m": block["world_xy_m"]}
    z.update(extra)
    return z


def line(lid, ltype, block, zone_id, in_direction, **extra):
    l = {"id": lid, "type": ltype, "zone": zone_id, "points": block["image_px"],
         "world_xy_m": block["world_xy_m"], "in_direction": in_direction}
    l.update(extra)
    return l


def base(camera_id, clip, module, src):
    cam = src["camera"]
    return {
        "camera_id": camera_id,
        "frame_size": cam["resolution"],
        "module": module,
        "source_zones": f"data/sintetic/{clip}/zones.json",
        "calibration": cam,
        "zones": [],
        "lines": [],
        "params": {},
    }


def toilets(camera_id, clip):
    src = json.loads((SRC / clip / "zones.json").read_text())
    out = base(camera_id, clip, "toilets", src)
    lane = src["queue_lane"]
    w, l = lane["size_m"]
    out["zones"].append(zone("Q1", "queue", lane, area_m2=round(w * l, 2)))
    # spre cabine = în sus în imagine
    out["lines"].append(line("Q1_served", "service_line", src["service_line"], "Q1", "up",
                             note=src["service_line"].get("note", "")))
    out["lines"].append(line("Q1_entry", "entry", src["lane_entrance_line"], "Q1", "up"))
    return out


def booth(camera_id, clip):
    src = json.loads((SRC / clip / "zones.json").read_text())
    out = base(camera_id, clip, "booth", src)
    z = src["zones"]
    out["zones"] += [
        zone("corridor", "corridor", z["measured_strip"]),
        zone("front", "front", z["stop_zone"]),
        zone("inside", "inside", z["customer_area"]),
    ]
    out["lines"].append(line("inside_entry", "entry", z["entrance_line"], "inside", "up"))
    out["params"] = {"stop_seconds": 4, "enter_seconds": 2, "min_track_seconds": 1}
    return out


def fall(camera_id, clip):
    src = json.loads((SRC / clip / "zones.json").read_text())
    out = base(camera_id, clip, "safety", src)
    out["zones"].append(zone("fall_spot", "area", src["fall_spot"]))
    out["params"] = {"fall_seconds": 7}
    return out


def restricted(camera_id, clip):
    src = json.loads((SRC / clip / "zones.json").read_text())
    out = base(camera_id, clip, "safety", src)
    fa = src["forbidden_area"]
    out["zones"].append(zone("R1", "restricted", fa, area_m2=fa["area_m2"]))
    pb = src["public_boundary"]
    # partea publicului e spre cameră (jos în imagine) → intrarea în zonă = în sus
    out["lines"].append(line("R1_boundary", "boundary", pb, "R1", "up",
                             note="public_side: " + pb.get("public_side", "")))
    out["params"] = {"restricted_seconds": 1}
    return out


JOBS = [
    ("cam_queue_few", "toilets_queue_few", toilets),
    ("cam_queue_many", "toilets_queue_many", toilets),
    ("cam_booth", "booth_busy", booth),
    ("cam_fall", "fall_yes_plaza", fall),
    ("cam_restricted", "restricted_backstage", restricted),
]

if __name__ == "__main__":
    DST.mkdir(parents=True, exist_ok=True)
    for camera_id, clip, fn in JOBS:
        path = DST / f"{camera_id}.json"
        path.write_text(json.dumps(fn(camera_id, clip), indent=2, ensure_ascii=False) + "\n")
        print("scris", path.relative_to(ROOT))

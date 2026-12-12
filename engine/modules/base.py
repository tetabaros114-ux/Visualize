"""Interfața comună a modulelor.

Un modul primește, la fiecare cadru procesat, un `FrameTracks` (oamenii confirmați, trecerile de
linie, intrările/ieșirile din zone, zonele scalate la cadru) și emite evenimente în schema din
CLAUDE.md prin `self.emit(type, zone_id, data)`:

    { "type": "metric | alert | status", "module": <nume>, "camera_id": ..., "zone_id": ...,
      "ts": ..., "data": { ... } }

Pragurile vin din `params` (fișierul de zone al camerei), cu valorile implicite din `DEFAULTS`.
La buclă / repornire se apelează `reset()`.
"""
from typing import Callable

from ..geometry import ZoneSet
from ..tracks import FrameTracks

Emit = Callable[[str, str, str | None, dict], dict]  # (type, module, zone_id, data)


class Module:
    name = "base"
    DEFAULTS: dict = {}
    needs_image = False  # True = primește și cadrul (pose, flux optic)

    def __init__(self, camera_id: str, zones: ZoneSet, params: dict, emit: Emit):
        self.camera_id = camera_id
        self.zones = zones
        self.params = {**self.DEFAULTS, **(params or {})}
        self._emit = emit
        self.reset()

    def emit(self, type_: str, zone_id: str | None, data: dict) -> dict:
        return self._emit(type_, self.name, zone_id, data)

    def reset(self) -> None:
        """Starea modulului de la zero (buclă nouă a clipului / repornire)."""

    def on_frame(self, ft: FrameTracks) -> None:
        raise NotImplementedError

    def overlay(self) -> dict:
        """Opțional, pentru desenul din flux: zone_id → {"label", "color" (BGR), "boxes", "points"}."""
        return {}

    def annotate(self, img) -> None:
        """Opțional: desen propriu al modulului peste cadrul adnotat (de ex. omul căzut), pe loc."""

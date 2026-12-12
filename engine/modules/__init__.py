"""Registrul modulelor: numele din `modules` (config/cameras.json) → clasa.
Modulele încă neimplementate se ignoră cu un avertisment."""
from .base import Module
from .booth import BoothModule
from .crowd import CrowdModule
from .debug import DebugModule
from .safety import SafetyModule
from .toilets import ToiletsModule

REGISTRY: dict[str, type[Module]] = {
    "booth": BoothModule,
    "crowd": CrowdModule,
    "debug": DebugModule,
    "safety": SafetyModule,
    "toilets": ToiletsModule,
}

__all__ = ["Module", "REGISTRY"]

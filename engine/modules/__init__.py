"""Registrul modulelor: numele din `modules` (config/cameras.json) → clasa.
Modulele încă neimplementate se ignoră cu un avertisment."""
from .base import Module
from .debug import DebugModule

REGISTRY: dict[str, type[Module]] = {
    "debug": DebugModule,
}

__all__ = ["Module", "REGISTRY"]

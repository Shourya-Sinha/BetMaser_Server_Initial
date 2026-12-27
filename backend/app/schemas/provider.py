from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


ProviderKind = Literal["local", "cloud"]
ProviderConnectionStatus = Literal[
    "connected",
    "not_configured",
    "not_enabled",
    "unavailable",
    "unauthorized",
    "rate_limited",
    "model_missing",
    "not_loaded",
    "invalid_response",
]


class ProviderStatusRead(BaseModel):
    name: str
    label: str
    kind: ProviderKind
    configured: bool
    enabled: bool
    status: ProviderConnectionStatus
    message: str
    checked_at: datetime
    model: str | None = None
    automatic: bool = False
    installed: bool | None = None
    loaded: bool | None = None
    memory_bytes: int | None = None
    memory_vram_bytes: int | None = None
    expires_at: datetime | None = None

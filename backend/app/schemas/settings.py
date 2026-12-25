from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


Theme = Literal["dark", "light", "system"]


class SettingsRead(BaseModel):
    theme: Theme = "dark"
    sidebar_collapsed: bool = False
    local_only: bool = True
    cloud_usage_permission: bool = False
    search_provider: str = Field(default="searxng", max_length=80)
    search_result_limit: int = Field(default=5, ge=1, le=20)
    region: str = Field(default="us", pattern=r"^[A-Za-z]{2}$")
    language: str = Field(default="en", pattern=r"^[A-Za-z]{2}(?:-[A-Za-z]{2})?$")
    default_model: str = Field(default="auto", max_length=100)


class SettingsUpdate(BaseModel):
    theme: Theme | None = None
    sidebar_collapsed: bool | None = None
    local_only: bool | None = None
    cloud_usage_permission: bool | None = None
    search_provider: str | None = Field(default=None, max_length=80)
    search_result_limit: int | None = Field(default=None, ge=1, le=20)
    region: str | None = Field(default=None, pattern=r"^[A-Za-z]{2}$")
    language: str | None = Field(default=None, pattern=r"^[A-Za-z]{2}(?:-[A-Za-z]{2})?$")
    default_model: str | None = Field(default=None, max_length=100)

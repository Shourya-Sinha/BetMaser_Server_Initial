"""Environment-based application configuration."""

from __future__ import annotations

import json
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Settings loaded from environment variables or a local .env file."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "NOVA AI"
    app_version: str = "0.1.0"
    database_url: str = "sqlite:///./data/nova.db"
    cors_origins: str = '["http://localhost:3000", "http://127.0.0.1:3000"]'
    log_level: str = "info"
    searxng_base_url: str = "http://127.0.0.1:8080"
    search_timeout_seconds: float = 10.0

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse the JSON origin list without ever using a wildcard by default."""
        try:
            origins = json.loads(self.cors_origins)
        except json.JSONDecodeError as exc:
            raise ValueError("CORS_ORIGINS must be a valid JSON array") from exc
        if not isinstance(origins, list) or not all(
            isinstance(origin, str) and origin for origin in origins
        ):
            raise ValueError("CORS_ORIGINS must be a JSON array of non-empty strings")
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()

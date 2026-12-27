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
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen3.5:4b"
    ollama_timeout_seconds: float = 120.0
    # Negative values keep the selected model resident after its first load.
    ollama_keep_alive: int = -1
    ai_provider_priority: str = "groq,gemini,openrouter,cerebras,ollama"
    groq_api_key: str = ""
    groq_model: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    gemini_api_key: str = ""
    gemini_model: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    gemini_timeout_seconds: float = 60.0
    openrouter_api_key: str = ""
    openrouter_model: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    cerebras_api_key: str = ""
    cerebras_model: str = ""
    cerebras_base_url: str = "https://api.cerebras.ai/v1"
    edge_tts_voice: str = "en-GB-SoniaNeural"
    edge_tts_hindi_voice: str = "hi-IN-SwaraNeural"
    edge_tts_timeout_seconds: float = 20.0

    @property
    def ai_provider_priority_list(self) -> list[str]:
        return [name.strip() for name in self.ai_provider_priority.split(",") if name.strip()]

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

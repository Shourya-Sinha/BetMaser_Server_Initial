from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

import httpx

from app.core.config import Settings
from app.schemas.provider import ProviderConnectionStatus, ProviderKind, ProviderStatusRead
from app.schemas.settings import SettingsRead
from app.services.model_catalog import (
    ModelCatalogError,
    cloud_model_list_request,
    fetch_free_cloud_model_async,
)


logger = logging.getLogger(__name__)

PROVIDER_ORDER = ("groq", "gemini", "openrouter", "cerebras", "ollama")
PROVIDER_LABELS = {
    "groq": "Groq",
    "gemini": "Gemini",
    "openrouter": "OpenRouter",
    "cerebras": "Cerebras",
    "ollama": "Ollama (local)",
}
CHECK_TIMEOUT_SECONDS = 5.0


@dataclass(frozen=True)
class _ProviderConfig:
    name: str
    label: str
    kind: ProviderKind
    configured: bool
    enabled: bool
    model: str
    base_url: str
    api_key: str
    message: str
    automatic: bool = False


def _config_for(
    name: str, configuration: Settings, workspace_settings: SettingsRead
) -> _ProviderConfig:
    label = PROVIDER_LABELS[name]
    if name == "ollama":
        model = (
            configuration.ollama_model
            if workspace_settings.default_model in {"", "auto"}
            else workspace_settings.default_model
        )
        base_url = configuration.ollama_base_url
        configured = bool(base_url.strip() and model.strip())
        return _ProviderConfig(
            name=name,
            label=label,
            kind="local",
            configured=configured,
            enabled=True,
            model=model,
            base_url=base_url,
            api_key="",
            message="" if configured else "Set OLLAMA_BASE_URL and OLLAMA_MODEL in the backend environment.",
        )

    api_key = (getattr(configuration, f"{name}_api_key", "") or "").strip()
    model = (getattr(configuration, f"{name}_model", "") or "").strip()
    base_url = (getattr(configuration, f"{name}_base_url", "") or "").strip()
    configured = bool(api_key and base_url)
    automatic = bool(configured and not model)
    if configured:
        message = ""
    elif not api_key and not model:
        message = (
            f"{label} is not configured. Set {name.upper()}_API_KEY in the backend environment. "
            f"{name.upper()}_MODEL is optional for automatic free-first selection."
        )
    elif not api_key:
        message = f"{name.upper()}_API_KEY is not configured; an API key is required."
    else:
        message = f"{name.upper()}_BASE_URL is not configured."
    return _ProviderConfig(
        name=name,
        label=label,
        kind="cloud",
        configured=configured,
        enabled=workspace_settings.cloud_usage_permission,
        model=model,
        base_url=base_url,
        api_key=api_key,
        message=message,
        automatic=automatic,
    )


def _result(
    config: _ProviderConfig,
    status: ProviderConnectionStatus,
    message: str,
    **details: Any,
) -> ProviderStatusRead:
    selected_model = details.pop("model", config.model or None)
    return ProviderStatusRead(
        name=config.name,
        label=config.label,
        kind=config.kind,
        configured=config.configured,
        enabled=config.enabled,
        status=status,
        message=message,
        checked_at=datetime.now(timezone.utc),
        model=selected_model,
        automatic=config.automatic,
        **details,
    )


def _http_error(config: _ProviderConfig, response: httpx.Response) -> ProviderStatusRead | None:
    if response.status_code == 429:
        return _result(
            config,
            "rate_limited",
            f"{config.label} rate limit or quota reached (HTTP 429). Remaining quota is not reported.",
        )
    if response.status_code in {401, 403}:
        return _result(
            config,
            "unauthorized",
            f"{config.label} API key was rejected (HTTP {response.status_code}).",
        )
    if response.status_code >= 400:
        return _result(
            config,
            "unavailable",
            f"{config.label} returned HTTP {response.status_code}.",
        )
    return None


def _json_object(response: httpx.Response) -> dict[str, Any] | None:
    try:
        payload = response.json()
    except (TypeError, ValueError):
        return None
    return payload if isinstance(payload, dict) else None


def _normalise_model(value: str, *, local: bool = False) -> str:
    name = value.strip().lower()
    if name.startswith("models/"):
        name = name.removeprefix("models/")
    if local and ":" not in name.rsplit("/", 1)[-1]:
        name = f"{name}:latest"
    return name


def _model_names(payload: dict[str, Any]) -> set[str] | None:
    models = payload.get("models")
    if not isinstance(models, list):
        models = payload.get("data")
    if not isinstance(models, list):
        return None
    names: set[str] = set()
    for item in models:
        if not isinstance(item, dict):
            continue
        value = item.get("id") or item.get("model") or item.get("name")
        if isinstance(value, str):
            names.add(_normalise_model(value))
    return names


def _cloud_result(
    config: _ProviderConfig, response: httpx.Response
) -> ProviderStatusRead:
    error = _http_error(config, response)
    if error:
        return error
    payload = _json_object(response)
    names = _model_names(payload) if payload is not None else None
    if names is None:
        return _result(
            config,
            "invalid_response",
            f"{config.label} returned an unreadable model list.",
        )
    return _result(
        config,
        "connected",
        "API key accepted and model list is reachable. Configured model and remaining quota were not tested.",
    )


async def _get_json(
    client: httpx.AsyncClient,
    url: str,
    *,
    headers: dict[str, str],
    params: dict[str, str] | None = None,
) -> httpx.Response:
    return await client.get(url, headers=headers, params=params)


def _catalog_error(
    config: _ProviderConfig, error: ModelCatalogError
) -> ProviderStatusRead:
    status: ProviderConnectionStatus
    if error.kind == "unauthorized" or error.status_code in {401, 403}:
        status = "unauthorized"
    elif error.kind == "rate_limited" or error.status_code == 429:
        status = "rate_limited"
    elif error.kind == "invalid_response":
        status = "invalid_response"
    else:
        # In particular, no_free_model never falls back to a paid model.
        status = "unavailable"
    message = str(error)
    if status == "rate_limited" and "Remaining quota is not reported" not in message:
        message += " Remaining quota is not reported."
    return _result(config, status, message)


async def _check_cloud(
    config: _ProviderConfig, transport: httpx.BaseTransport | None
) -> ProviderStatusRead:
    if config.automatic:
        try:
            selected = await fetch_free_cloud_model_async(
                config.name,
                config.base_url,
                config.api_key,
                timeout=CHECK_TIMEOUT_SECONDS,
                transport=transport,
            )
        except ModelCatalogError as exc:
            return _catalog_error(config, exc)
        return _result(
            config,
            "connected",
            "Automatic free-first mode selected a free or zero-cost chat model "
            "from the catalog. API key accepted; plan availability and remaining "
            "quota were not tested.",
            model=selected,
        )

    url, headers, params = cloud_model_list_request(
        config.name, config.base_url, config.api_key
    )
    try:
        async with httpx.AsyncClient(
            timeout=CHECK_TIMEOUT_SECONDS,
            transport=transport,
            follow_redirects=False,
            trust_env=False,
        ) as client:
            response = await _get_json(client, url, headers=headers, params=params)
    except (httpx.HTTPError, ValueError, UnicodeError):
        return _result(
            config,
            "unavailable",
            f"Could not reach {config.label} from the backend.",
        )
    return _cloud_result(config, response)


def _nonnegative_integer(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None


def _ollama_error(config: _ProviderConfig, response: httpx.Response) -> ProviderStatusRead | None:
    if response.status_code == 429:
        return _result(
            config,
            "rate_limited",
            "Ollama rate limit reached (HTTP 429).",
        )
    if response.status_code in {401, 403}:
        return _result(
            config,
            "unavailable",
            f"Ollama requires authentication or rejected the request (HTTP {response.status_code}).",
        )
    return _http_error(config, response)


async def _check_ollama(
    config: _ProviderConfig, transport: httpx.BaseTransport | None
) -> ProviderStatusRead:
    try:
        async with httpx.AsyncClient(
            timeout=CHECK_TIMEOUT_SECONDS,
            transport=transport,
            follow_redirects=False,
            trust_env=False,
        ) as client:
            tags_response, ps_response = await asyncio.gather(
                _get_json(client, f"{config.base_url.rstrip('/')}/api/tags", headers={"Accept": "application/json"}),
                _get_json(client, f"{config.base_url.rstrip('/')}/api/ps", headers={"Accept": "application/json"}),
            )
    except (httpx.HTTPError, ValueError, UnicodeError):
        return _result(
            config,
            "unavailable",
            "Could not reach Ollama from the backend. Check OLLAMA_BASE_URL and the server's reachable listen address; Docker on Windows needs the Windows host address, not the container's localhost.",
        )

    for response in (tags_response, ps_response):
        error = _ollama_error(config, response)
        if error:
            return error
    tags = _json_object(tags_response)
    running = _json_object(ps_response)
    installed_names = _model_names(tags) if tags is not None else None
    running_models = running.get("models") if running is not None else None
    if installed_names is None or not isinstance(running_models, list):
        return _result(
            config,
            "invalid_response",
            "Ollama returned an unreadable installed or running model list.",
        )

    configured_model = _normalise_model(config.model, local=True)
    installed = configured_model in {
        _normalise_model(str(item), local=True) for item in installed_names
    }
    loaded_model: dict[str, Any] | None = None
    for item in running_models:
        if not isinstance(item, dict):
            continue
        value = item.get("model") or item.get("name")
        if isinstance(value, str) and _normalise_model(value, local=True) == configured_model:
            loaded_model = item
            break
    loaded = loaded_model is not None
    if not installed:
        return _result(
            config,
            "model_missing",
            "Ollama is reachable, but the configured model is not installed.",
            installed=False,
            loaded=loaded,
        )

    details: dict[str, Any] = {"installed": True, "loaded": loaded}
    if loaded_model is not None:
        details["memory_bytes"] = _nonnegative_integer(loaded_model.get("size"))
        details["memory_vram_bytes"] = _nonnegative_integer(loaded_model.get("size_vram"))
        expires_at = loaded_model.get("expires_at")
        if isinstance(expires_at, str):
            try:
                details["expires_at"] = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
            except ValueError:
                logger.info("Ollama returned an invalid model expiry timestamp")
    if not loaded:
        return _result(
            config,
            "not_loaded",
            "Ollama is reachable and the configured model is installed, but it is not currently loaded.",
            **details,
        )
    return _result(
        config,
        "connected",
        "Ollama is reachable and the configured model is installed and loaded. No generation was requested.",
        **details,
    )


async def _check_one(
    config: _ProviderConfig, transport: httpx.BaseTransport | None
) -> ProviderStatusRead:
    if not config.configured:
        return _result(config, "not_configured", config.message)
    if not config.enabled:
        return _result(
            config,
            "not_enabled",
            "Enable Allow cloud AI usage in Settings to use this provider.",
        )
    try:
        if config.name == "ollama":
            return await _check_ollama(config, transport)
        return await _check_cloud(config, transport)
    except Exception as exc:
        logger.error(
            "Provider status check failed for %s (%s)",
            config.name,
            type(exc).__name__,
        )
        return _result(config, "unavailable", "The connection check failed.")


async def check_provider_connections(
    configuration: Settings,
    workspace_settings: SettingsRead,
    transport: httpx.BaseTransport | None = None,
) -> list[ProviderStatusRead]:
    """Check providers concurrently without generating answers or exposing credentials."""
    configs = [_config_for(name, configuration, workspace_settings) for name in PROVIDER_ORDER]
    return list(await asyncio.gather(*(_check_one(config, transport) for config in configs)))

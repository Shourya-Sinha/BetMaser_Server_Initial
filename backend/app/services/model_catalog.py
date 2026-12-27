from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any

import httpx


CATALOG_TIMEOUT_SECONDS = 10.0

_PROVIDER_LABELS = {
    "groq": "Groq",
    "gemini": "Gemini",
    "openrouter": "OpenRouter",
    "cerebras": "Cerebras",
}
_NON_CHAT_TOKENS = (
    "whisper",
    "embed",
    "image",
    "tts",
    "text-to-speech",
    "transcri",
    "rerank",
    "guard",
    "safety",
    "moderation",
    "live",
    "speech",
    "audio",
)
_PRICE_KEY_PARTS = (
    "price",
    "cost",
    "prompt",
    "completion",
    "input",
    "output",
    "request",
    "image",
    "websearch",
    "reasoning",
)


class ModelCatalogError(Exception):
    """A provider catalog error that is safe to show to a user."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        kind: str = "unavailable",
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.kind = kind


def _provider_label(provider: str) -> str:
    return _PROVIDER_LABELS.get(provider, provider.replace("_", " ").title())


def model_entries(payload: dict[str, Any]) -> list[dict[str, Any]] | None:
    """Return provider model entries, or None for an unreadable payload."""
    entries = payload.get("data")
    if not isinstance(entries, list):
        entries = payload.get("models")
    if not isinstance(entries, list):
        return None
    return [entry for entry in entries if isinstance(entry, dict)]


def cloud_model_list_request(
    provider: str,
    base_url: str,
    api_key: str,
    *,
    automatic: bool = False,
) -> tuple[str, dict[str, str], dict[str, str] | None]:
    """Build a provider-specific model-list request without exposing credentials."""
    base = base_url.rstrip("/")
    if provider == "gemini":
        return (
            f"{base}/models",
            {"x-goog-api-key": api_key, "Accept": "application/json"},
            None,
        )
    if provider == "openrouter" and automatic:
        return (
            f"{base}/models/user",
            {
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
            },
            None,
        )
    params = {"limit": "1"} if provider == "openrouter" else None
    return (
        f"{base}/models",
        {
            "Authorization": f"Bearer {api_key}",
            "Accept": "application/json",
        },
        params,
    )


def _model_id(entry: dict[str, Any]) -> str | None:
    values = (
        entry.get("id"),
        entry.get("baseModelId"),
        entry.get("model"),
        entry.get("name"),
    )
    for value in values:
        if isinstance(value, str) and value.strip():
            model_id = value.strip()
            return model_id.removeprefix("models/") or None
    return None


def _chat_capable(provider: str, entry: dict[str, Any], model_id: str) -> bool:
    """Use capability metadata when present, with a conservative ID fallback."""
    lowered = model_id.lower()
    if any(token in lowered for token in _NON_CHAT_TOKENS):
        return False
    if entry.get("chat") is False or entry.get("is_chat") is False:
        return False
    capabilities = entry.get("capabilities")
    if isinstance(capabilities, dict) and capabilities.get("chat") is False:
        return False

    methods = entry.get("supportedGenerationMethods")
    if isinstance(methods, list):
        return any(
            method in {"generateContent", "streamGenerateContent", "chat"}
            for method in methods
            if isinstance(method, str)
        )
    endpoints = entry.get("endpoints")
    if isinstance(endpoints, list):
        for endpoint in endpoints:
            if not isinstance(endpoint, dict):
                continue
            path = str(endpoint.get("api") or endpoint.get("path") or "")
            if path.rstrip("/").endswith("/chat/completions") or "generateContent" in path:
                return True
        return False

    architecture = entry.get("architecture")
    if isinstance(architecture, dict) and isinstance(architecture.get("modality"), str):
        modality = architecture["modality"].lower().replace(" ", "")
        input_part, separator, output_part = modality.partition("->")
        if not separator or "text" not in input_part or "text" not in output_part:
            return False

    input_modalities = entry.get("input_modalities")
    output_modalities = entry.get("output_modalities")
    if isinstance(input_modalities, list) and isinstance(output_modalities, list):
        return (
            any("text" in str(item).lower() for item in input_modalities)
            and any("text" in str(item).lower() for item in output_modalities)
        )
    # Gemini exposes generation methods explicitly; do not infer chat support from an ID.
    if provider == "gemini":
        return False
    # OpenAI-compatible catalogs often expose only IDs. Their chat adapter and the
    # known non-chat exclusions above provide the capability check in that case.
    return True


def _price(value: Any) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        parsed = Decimal(str(value).strip())
    except (InvalidOperation, ValueError, TypeError):
        return None
    if not parsed.is_finite() or parsed < 0:
        return None
    return parsed


def _normalise_price_key(key: Any) -> str:
    return str(key).lower().replace("_", "").replace("-", "").replace(" ", "")


def _looks_like_price_key(key: Any) -> bool:
    normalised = _normalise_price_key(key)
    if any(part in normalised for part in ("token", "count", "limit")) and not any(
        part in normalised for part in ("price", "cost")
    ):
        return False
    return any(part in normalised for part in _PRICE_KEY_PARTS)


def _find_price(pricing: dict[str, Any], names: set[str]) -> Decimal | None:
    for key, value in pricing.items():
        if _normalise_price_key(key) in names:
            return _price(value)
    return None


def _pricing(entry: dict[str, Any]) -> dict[str, Any] | None:
    pricing = entry.get("pricing")
    if isinstance(pricing, dict):
        return pricing
    if "pricing" in entry:
        return None
    flattened = {
        key: value
        for key, value in entry.items()
        if isinstance(key, str) and _looks_like_price_key(key)
    }
    return flattened or None


_INPUT_PRICE_KEYS = {
    "prompt",
    "input",
    "inputprice",
    "inputcost",
    "promptprice",
    "promptcost",
}
_OUTPUT_PRICE_KEYS = {
    "completion",
    "output",
    "outputprice",
    "outputcost",
    "completionprice",
    "completioncost",
}


def _zero_cost(entry: dict[str, Any]) -> bool:
    pricing = _pricing(entry)
    if not pricing:
        return False
    input_price = _find_price(pricing, _INPUT_PRICE_KEYS)
    output_price = _find_price(pricing, _OUTPUT_PRICE_KEYS)
    if input_price is None or output_price is None:
        return False
    if input_price != 0 or output_price != 0:
        return False
    for key, value in pricing.items():
        parsed = _price(value)
        if parsed is not None:
            if parsed != 0:
                return False
        elif _looks_like_price_key(key):
            return False
    return True


def _has_conflicting_price(entry: dict[str, Any]) -> bool:
    pricing = _pricing(entry)
    if pricing is None:
        return "pricing" in entry
    if not pricing:
        return False
    for key, value in pricing.items():
        parsed = _price(value)
        if parsed is not None:
            if parsed != 0:
                return True
        elif _looks_like_price_key(key):
            return True
    return False


def _explicit_free(entry: dict[str, Any], provider: str, model_id: str) -> bool:
    if (
        entry.get("free") is True
        or entry.get("is_free") is True
        or entry.get("isFree") is True
    ):
        return True
    return provider == "openrouter" and model_id.lower().endswith(":free")


def select_free_chat_model(
    provider: str,
    entries: list[dict[str, Any]],
) -> str | None:
    """Select a verified free chat model, never a paid or unknown-price model."""
    candidates: list[tuple[int, int, str]] = []
    for index, entry in enumerate(entries):
        model_id = _model_id(entry)
        if model_id is None or not _chat_capable(provider, entry, model_id):
            continue
        zero_cost = _zero_cost(entry)
        explicit_free = _explicit_free(entry, provider, model_id) and not _has_conflicting_price(entry)
        if zero_cost or explicit_free:
            candidates.append((0 if zero_cost else 1, index, model_id))
    if not candidates:
        return None
    candidates.sort(key=lambda candidate: (candidate[0], candidate[1]))
    return candidates[0][2]


def free_model_from_response(provider: str, response: httpx.Response) -> str:
    """Convert a model-list response into a safe automatic model selection."""
    label = _provider_label(provider)
    if response.status_code in {401, 403}:
        raise ModelCatalogError(
            f"{label} API key was rejected.", status_code=response.status_code, kind="unauthorized"
        )
    if response.status_code == 429:
        raise ModelCatalogError(
            f"{label} rate limit or quota was reached.", status_code=429, kind="rate_limited"
        )
    if not 200 <= response.status_code < 300:
        raise ModelCatalogError(
            f"{label} model list returned HTTP {response.status_code}.",
            status_code=response.status_code,
        )
    try:
        payload = response.json()
    except (TypeError, ValueError, UnicodeError) as exc:
        raise ModelCatalogError(
            f"{label} returned an unreadable model list.", kind="invalid_response"
        ) from exc
    if not isinstance(payload, dict):
        raise ModelCatalogError(
            f"{label} returned an unreadable model list.", kind="invalid_response"
        )
    entries = model_entries(payload)
    if entries is None:
        raise ModelCatalogError(
            f"{label} returned an unreadable model list.", kind="invalid_response"
        )
    selected = select_free_chat_model(provider, entries)
    if selected is None:
        raise ModelCatalogError(
            f"No explicitly free chat model is available from {label}. "
            f"Set {provider.upper()}_MODEL to choose a model explicitly.",
            kind="no_free_model",
        )
    return selected


def fetch_free_cloud_model(
    provider: str,
    base_url: str,
    api_key: str,
    *,
    timeout: float = CATALOG_TIMEOUT_SECONDS,
    transport: httpx.BaseTransport | None = None,
) -> str:
    """Fetch and select a free cloud model without generating an answer."""
    url, headers, params = cloud_model_list_request(
        provider, base_url, api_key, automatic=True
    )
    try:
        with httpx.Client(
            timeout=timeout,
            transport=transport,
            follow_redirects=False,
            trust_env=False,
        ) as client:
            response = client.get(url, headers=headers, params=params)
    except (httpx.HTTPError, ValueError, UnicodeError) as exc:
        label = _provider_label(provider)
        raise ModelCatalogError(f"Could not reach {label} model list.") from exc
    return free_model_from_response(provider, response)


async def fetch_free_cloud_model_async(
    provider: str,
    base_url: str,
    api_key: str,
    *,
    timeout: float = CATALOG_TIMEOUT_SECONDS,
    transport: httpx.BaseTransport | None = None,
) -> str:
    """Async counterpart used by read-only provider status checks."""
    url, headers, params = cloud_model_list_request(
        provider, base_url, api_key, automatic=True
    )
    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            transport=transport,
            follow_redirects=False,
            trust_env=False,
        ) as client:
            response = await client.get(url, headers=headers, params=params)
    except (httpx.HTTPError, ValueError, UnicodeError) as exc:
        label = _provider_label(provider)
        raise ModelCatalogError(f"Could not reach {label} model list.") from exc
    return free_model_from_response(provider, response)

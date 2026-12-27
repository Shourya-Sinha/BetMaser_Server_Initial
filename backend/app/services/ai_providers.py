from __future__ import annotations

import logging
import math
import re
import threading
from dataclasses import dataclass
from typing import Any, Callable, Iterable, Protocol
from urllib.parse import quote, urlparse

import httpx

from app.services.model_catalog import ModelCatalogError


logger = logging.getLogger(__name__)


class ProviderError(Exception):
    """A provider failure that is safe to show to a user."""


class CitationError(Exception):
    """An answer contains missing or invalid source references."""


class AIProviderError(Exception):
    """No provider could produce a verified answer."""


@dataclass(frozen=True)
class ModelResponse:
    content: str
    provider: str
    model: str
    input_tokens: int | None = None
    output_tokens: int | None = None


class ModelProvider(Protocol):
    name: str

    def generate(self, messages: list[dict[str, str]]) -> ModelResponse:
        ...


def _validate_base_url(base_url: str, provider_name: str) -> str:
    try:
        if not isinstance(base_url, str) or not base_url.strip() or any(
            character.isspace() for character in base_url
        ):
            raise ProviderError(f"The {provider_name} URL is not configured correctly.")
        parsed = urlparse(base_url)
        # Accessing port also validates malformed values such as ":bad".
        parsed.port
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.query
            or parsed.fragment
        ):
            raise ProviderError(f"The {provider_name} URL is not configured correctly.")
    except ProviderError:
        raise
    except (ValueError, UnicodeError) as exc:
        raise ProviderError(f"The {provider_name} URL is not configured correctly.") from exc
    return base_url.rstrip("/")


def _integer(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    try:
        if isinstance(value, float) and not math.isfinite(value):
            return None
        return int(value)
    except (ValueError, OverflowError):
        return None


def _resolve_model(provider: Any) -> str:
    """Resolve an automatic model lazily and cache only a non-empty exact ID."""
    if provider.model:
        return provider.model
    if provider.model_resolver is None:
        raise ProviderError(f"The {provider.name} model is not configured.")
    with provider._model_lock:
        if provider.model:
            return provider.model
        try:
            selected = provider.model_resolver()
        except ModelCatalogError as exc:
            raise ProviderError(str(exc)) from exc
        except ProviderError:
            raise
        except Exception as exc:
            raise ProviderError(
                f"Automatic model selection failed for {provider.name}."
            ) from exc
        if not isinstance(selected, str) or not selected.strip():
            raise ProviderError(
                f"Automatic model selection failed for {provider.name}."
            )
        provider.model = selected.strip()
        return provider.model


class OllamaProvider:
    name = "ollama"
    _preloaded: set[tuple[str, str, int]] = set()
    _preload_lock = threading.Lock()

    def __init__(
        self,
        base_url: str,
        model: str,
        timeout_seconds: float = 120.0,
        transport: httpx.BaseTransport | None = None,
        keep_alive: int = -1,
    ) -> None:
        self.base_url = _validate_base_url(base_url, self.name)
        if not model.strip():
            raise ProviderError("The Ollama model is not configured.")
        self.model = model.strip()
        self.timeout_seconds = timeout_seconds
        self.transport = transport
        self.keep_alive = keep_alive

    def prepare(self) -> None:
        """Preload once per backend process without producing an answer."""
        if self.keep_alive == 0:
            return
        key = (self.base_url, self.model, self.keep_alive)
        with self._preload_lock:
            if key in self._preloaded:
                return
            try:
                with httpx.Client(
                    timeout=self.timeout_seconds,
                    transport=self.transport,
                    follow_redirects=False,
                    trust_env=False,
                ) as client:
                    response = client.post(
                        f"{self.base_url}/api/chat",
                        json={
                            "model": self.model,
                            "stream": False,
                            "keep_alive": self.keep_alive,
                        },
                    )
            except (httpx.HTTPError, ValueError, UnicodeError) as exc:
                raise ProviderError("Ollama is unavailable.") from exc
            if response.status_code == 404:
                raise ProviderError("The configured Ollama model is not installed.")
            if response.status_code == 429:
                raise ProviderError("Ollama is rate limited.")
            if not 200 <= response.status_code < 300:
                raise ProviderError("Ollama is unavailable.")
            self._preloaded.add(key)

    def generate(self, messages: list[dict[str, str]]) -> ModelResponse:
        try:
            with httpx.Client(
                timeout=self.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
                trust_env=False,
            ) as client:
                response = client.post(
                    f"{self.base_url}/api/chat",
                    json={
                        "model": self.model,
                        "messages": messages,
                        "stream": False,
                        "keep_alive": self.keep_alive,
                    },
                )
        except (httpx.HTTPError, ValueError, UnicodeError) as exc:
            raise ProviderError("Ollama is unavailable.") from exc

        if response.status_code == 404:
            raise ProviderError("The configured Ollama model is not installed.")
        if response.status_code == 429:
            raise ProviderError("Ollama is rate limited.")
        try:
            response.raise_for_status()
            payload = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise ProviderError("Ollama returned an invalid response.") from exc
        if not isinstance(payload, dict):
            raise ProviderError("Ollama returned an invalid response.")

        message = payload.get("message")
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise ProviderError("Ollama returned an empty answer.")
        return ModelResponse(
            content=content.strip(),
            provider=self.name,
            model=str(payload.get("model") or self.model),
            input_tokens=_integer(payload.get("prompt_eval_count")),
            output_tokens=_integer(payload.get("eval_count")),
        )


class OpenAICompatibleProvider:
    """Adapter for Groq, OpenRouter, Cerebras, and compatible APIs."""

    name: str

    def __init__(
        self,
        name: str,
        api_key: str,
        model: str,
        base_url: str,
        timeout_seconds: float = 60.0,
        transport: httpx.BaseTransport | None = None,
        model_resolver: Callable[[], str] | None = None,
    ) -> None:
        self.name = name
        self.api_key = api_key
        self.model = model.strip()
        self.model_resolver = model_resolver
        self._model_lock = threading.Lock()
        self.base_url = _validate_base_url(base_url, name)
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    def generate(self, messages: list[dict[str, str]]) -> ModelResponse:
        model = _resolve_model(self)
        try:
            with httpx.Client(
                timeout=self.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                response = client.post(
                    f"{self.base_url}/chat/completions",
                    json={"model": model, "messages": messages, "stream": False},
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json",
                    },
                )
        except (httpx.HTTPError, ValueError, UnicodeError) as exc:
            raise ProviderError(f"{self.name} is unavailable.") from exc

        if response.status_code == 429:
            raise ProviderError(f"{self.name} rate limit or quota was reached.")
        if response.status_code in {401, 403}:
            raise ProviderError(f"{self.name} credentials were rejected.")
        try:
            response.raise_for_status()
            payload = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise ProviderError(f"{self.name} returned an invalid response.") from exc
        if not isinstance(payload, dict):
            raise ProviderError(f"{self.name} returned an invalid response.")

        choices = payload.get("choices")
        first_choice = choices[0] if isinstance(choices, list) and choices else None
        message = first_choice.get("message") if isinstance(first_choice, dict) else None
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise ProviderError(f"{self.name} returned an empty answer.")
        usage = payload.get("usage")
        usage = usage if isinstance(usage, dict) else {}
        return ModelResponse(
            content=content.strip(),
            provider=self.name,
            model=model,
            input_tokens=_integer(usage.get("prompt_tokens")),
            output_tokens=_integer(usage.get("completion_tokens")),
        )


class GeminiProvider:
    """Google Gemini generateContent REST adapter."""

    name = "gemini"

    def __init__(
        self,
        api_key: str,
        model: str,
        base_url: str = "https://generativelanguage.googleapis.com/v1beta",
        timeout_seconds: float = 60.0,
        transport: httpx.BaseTransport | None = None,
        model_resolver: Callable[[], str] | None = None,
    ) -> None:
        if not api_key:
            raise ProviderError("The Gemini API key is not configured.")
        if not model.strip() and model_resolver is None:
            raise ProviderError("The Gemini model is not configured.")
        self.api_key = api_key
        self.model = model.strip()
        self.model_resolver = model_resolver
        self._model_lock = threading.Lock()
        self.base_url = _validate_base_url(base_url, self.name)
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    def generate(self, messages: list[dict[str, str]]) -> ModelResponse:
        model = _resolve_model(self)
        system_parts: list[str] = []
        contents: list[dict[str, Any]] = []
        for message in messages:
            role = message.get("role")
            content = message.get("content")
            if not isinstance(content, str):
                continue
            if role == "system":
                system_parts.append(content)
                continue
            if role not in {"user", "assistant"}:
                continue
            contents.append(
                {
                    "role": "model" if role == "assistant" else "user",
                    "parts": [{"text": content}],
                }
            )
        if not contents:
            raise ProviderError("Gemini request has no content.")
        payload: dict[str, Any] = {"contents": contents}
        if system_parts:
            payload["systemInstruction"] = {"parts": [{"text": "\n".join(system_parts)}]}

        model_name = model.removeprefix("models/")
        url = f"{self.base_url}/models/{quote(model_name, safe='')}:generateContent"
        try:
            with httpx.Client(
                timeout=self.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                response = client.post(
                    url,
                    json=payload,
                    headers={
                        "x-goog-api-key": self.api_key,
                        "Content-Type": "application/json",
                    },
                )
        except (httpx.HTTPError, ValueError, UnicodeError) as exc:
            raise ProviderError("Gemini is unavailable.") from exc

        if response.status_code == 429:
            raise ProviderError("Gemini rate limit or quota was reached.")
        if response.status_code in {401, 403}:
            raise ProviderError("Gemini credentials were rejected.")
        try:
            response.raise_for_status()
            response_payload = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise ProviderError("Gemini returned an invalid response.") from exc
        if not isinstance(response_payload, dict):
            raise ProviderError("Gemini returned an invalid response.")

        candidates = response_payload.get("candidates")
        first_candidate = (
            candidates[0]
            if isinstance(candidates, list) and candidates and isinstance(candidates[0], dict)
            else None
        )
        content = first_candidate.get("content") if isinstance(first_candidate, dict) else None
        parts = content.get("parts") if isinstance(content, dict) else None
        text_parts = [
            part.get("text")
            for part in parts
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        ] if isinstance(parts, list) else []
        text = "".join(text_parts).strip()
        if not text:
            raise ProviderError("Gemini returned an empty answer.")
        usage = response_payload.get("usageMetadata")
        usage = usage if isinstance(usage, dict) else {}
        return ModelResponse(
            content=text,
            provider=self.name,
            model=str(response_payload.get("modelVersion") or model),
            input_tokens=_integer(usage.get("promptTokenCount")),
            output_tokens=_integer(usage.get("candidatesTokenCount")),
        )


def validate_citations(content: str, source_count: int) -> None:
    if source_count < 1:
        raise CitationError("No retrieved sources are available for citation.")
    if re.search(r"\]\s*\(", content):
        raise CitationError("Markdown link destinations are not allowed in answers.")
    if re.search(r"https?://", content, flags=re.IGNORECASE):
        raise CitationError("Answers must use citation markers instead of raw URLs.")
    markers = [int(value) for value in re.findall(r"\[(\d+)\]", content)]
    if not markers:
        raise CitationError("The answer does not contain citation markers.")
    if any(marker < 1 or marker > source_count for marker in markers):
        raise CitationError("The answer contains a citation outside the retrieved source list.")


class ModelRouter:
    """Try eligible providers in order and reject unverified answers."""

    def __init__(
        self,
        providers: Iterable[ModelProvider],
        initial_errors: Iterable[str] = (),
    ) -> None:
        self.providers = list(providers)
        self.initial_errors = list(initial_errors)

    def generate(
        self, messages: list[dict[str, str]], source_count: int
    ) -> ModelResponse:
        last_error: Exception | None = None
        error_messages: list[str] = list(dict.fromkeys(self.initial_errors))
        for provider in self.providers:
            try:
                prepare = getattr(provider, "prepare", None)
                if callable(prepare):
                    prepare()
                response = provider.generate(messages)
                validate_citations(response.content, source_count)
                return response
            except (ProviderError, CitationError) as exc:
                # HTTP 429/quota exhaustion is a ProviderError; try the next provider,
                # with the configured local Ollama provider remaining the final fallback.
                last_error = exc
                message = str(exc)
                if message and message not in error_messages:
                    error_messages.append(message)
                continue
            except Exception as exc:
                logger.error(
                    "Provider %s failed unexpectedly (%s)",
                    getattr(provider, "name", "unknown"),
                    type(exc).__name__,
                )
                last_error = exc
                message = "Provider returned an unexpected error."
                if message not in error_messages:
                    error_messages.append(message)
                continue
        details = f" Provider errors: {'; '.join(error_messages)}" if error_messages else ""
        raise AIProviderError(
            "No AI provider could generate a cited answer. Configure Ollama or enable a cloud provider in Settings."
            + details
        ) from last_error

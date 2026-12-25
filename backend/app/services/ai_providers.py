from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Iterable, Protocol
from urllib.parse import urlparse

import httpx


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
    parsed = urlparse(base_url)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
    ):
        raise ProviderError(f"The {provider_name} URL is not configured correctly.")
    return base_url.rstrip("/")


def _integer(value: Any) -> int | None:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return int(value)
    return None


class OllamaProvider:
    name = "ollama"

    def __init__(
        self,
        base_url: str,
        model: str,
        timeout_seconds: float = 120.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.base_url = _validate_base_url(base_url, self.name)
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    def generate(self, messages: list[dict[str, str]]) -> ModelResponse:
        try:
            with httpx.Client(
                timeout=self.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                response = client.post(
                    f"{self.base_url}/api/chat",
                    json={"model": self.model, "messages": messages, "stream": False},
                )
        except httpx.HTTPError as exc:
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

        message = payload.get("message") if isinstance(payload, dict) else None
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

    def __init__(
        self,
        name: str,
        api_key: str,
        model: str,
        base_url: str,
        timeout_seconds: float = 60.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.name = name
        self.api_key = api_key
        self.model = model
        self.base_url = _validate_base_url(base_url, name)
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    def generate(self, messages: list[dict[str, str]]) -> ModelResponse:
        try:
            with httpx.Client(
                timeout=self.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                response = client.post(
                    f"{self.base_url}/chat/completions",
                    json={"model": self.model, "messages": messages, "stream": False},
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json",
                    },
                )
        except httpx.HTTPError as exc:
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

        choices = payload.get("choices") if isinstance(payload, dict) else None
        first_choice = choices[0] if isinstance(choices, list) and choices else None
        message = first_choice.get("message") if isinstance(first_choice, dict) else None
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise ProviderError(f"{self.name} returned an empty answer.")
        usage = payload.get("usage") if isinstance(payload, dict) else None
        usage = usage if isinstance(usage, dict) else {}
        return ModelResponse(
            content=content.strip(),
            provider=self.name,
            model=self.model,
            input_tokens=_integer(usage.get("prompt_tokens")),
            output_tokens=_integer(usage.get("completion_tokens")),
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

    def __init__(self, providers: Iterable[ModelProvider]) -> None:
        self.providers = list(providers)

    def generate(
        self, messages: list[dict[str, str]], source_count: int
    ) -> ModelResponse:
        last_error: Exception | None = None
        error_messages: list[str] = []
        for provider in self.providers:
            try:
                response = provider.generate(messages)
                validate_citations(response.content, source_count)
                return response
            except (ProviderError, CitationError) as exc:
                last_error = exc
                message = str(exc)
                if message and message not in error_messages:
                    error_messages.append(message)
                continue
        details = f" Provider errors: {'; '.join(error_messages)}" if error_messages else ""
        raise AIProviderError(
            "No AI provider could generate a cited answer. Configure Ollama or enable a cloud provider in Settings."
            + details
        ) from last_error

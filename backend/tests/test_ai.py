from __future__ import annotations

import json

import httpx
import pytest

from app.services.ai_providers import (
    AIProviderError,
    CitationError,
    ModelResponse,
    ModelRouter,
    OllamaProvider,
    OpenAICompatibleProvider,
    ProviderError,
    validate_citations,
)


class StubProvider:
    def __init__(self, name: str, response: ModelResponse | None = None, error: Exception | None = None):
        self.name = name
        self.response = response
        self.error = error

    def generate(self, messages: list[dict[str, str]]) -> ModelResponse:
        if self.error:
            raise self.error
        if self.response is None:
            raise AssertionError("No stub response configured")
        return self.response


def test_router_falls_back_after_provider_failure() -> None:
    expected = ModelResponse(content="A cited answer. [1]", provider="local", model="test")
    router = ModelRouter(
        [
            StubProvider("cloud", error=ProviderError("rate limited")),
            StubProvider("local", response=expected),
        ]
    )

    assert router.generate([{"role": "user", "content": "question"}], 1) == expected


def test_router_rejects_invalid_citations_and_tries_next_provider() -> None:
    expected = ModelResponse(content="Verified answer. [1]", provider="local", model="test")
    router = ModelRouter(
        [
            StubProvider("cloud", response=ModelResponse("Bad citation. [9]", "cloud", "test")),
            StubProvider("local", response=expected),
        ]
    )

    assert router.generate([], 1) == expected


def test_router_reports_safe_error_when_all_providers_fail() -> None:
    router = ModelRouter([StubProvider("cloud", error=ProviderError("unavailable"))])
    with pytest.raises(AIProviderError, match="No AI provider"):
        router.generate([], 1)


def test_router_reports_safe_provider_details() -> None:
    router = ModelRouter([StubProvider("ollama", error=ProviderError("Ollama is unavailable."))])
    with pytest.raises(AIProviderError) as exc_info:
        router.generate([], 1)
    assert "Ollama is unavailable" in str(exc_info.value)


def test_citation_validation_requires_retrieved_sources() -> None:
    with pytest.raises(CitationError):
        validate_citations("Answer without references", 1)
    with pytest.raises(CitationError):
        validate_citations("Answer [2]", 1)
    validate_citations("Answer [1]", 1)
    with pytest.raises(CitationError, match="raw URLs"):
        validate_citations("See https://example.com [1]", 1)
    with pytest.raises(CitationError, match="Markdown"):
        validate_citations("See [the source](https://example.com)", 1)


def test_ollama_adapter_uses_chat_api_and_reads_usage() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/chat"
        payload = json.loads(request.content)
        assert payload["stream"] is False
        assert payload["model"] == "qwen3.5:4b"
        return httpx.Response(
            200,
            json={
                "model": "qwen3.5:4b",
                "message": {"content": "Local answer [1]"},
                "prompt_eval_count": 10,
                "eval_count": 5,
            },
        )

    provider = OllamaProvider(
        "http://ollama.test",
        "qwen3.5:4b",
        transport=httpx.MockTransport(handler),
    )
    response = provider.generate([{"role": "user", "content": "question"}])

    assert response.content == "Local answer [1]"
    assert response.input_tokens == 10
    assert response.output_tokens == 5


def test_openai_compatible_adapter_uses_backend_authorization() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer test-key"
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": "Cloud answer [1]"}}],
                "usage": {"prompt_tokens": 8, "completion_tokens": 4},
            },
        )

    provider = OpenAICompatibleProvider(
        "groq",
        "test-key",
        "test-model",
        "https://groq.test/v1",
        transport=httpx.MockTransport(handler),
    )
    response = provider.generate([{"role": "user", "content": "question"}])

    assert response.provider == "groq"
    assert response.content == "Cloud answer [1]"
    assert response.output_tokens == 4

from __future__ import annotations

import json

import httpx
import pytest

from app.core.config import Settings
from app.schemas.settings import SettingsRead
from app.services.ai_providers import (
    AIProviderError,
    CitationError,
    GeminiProvider,
    ModelResponse,
    ModelRouter,
    OllamaProvider,
    OpenAICompatibleProvider,
    ProviderError,
    validate_citations,
)
from app.services.ai_service import create_answer_service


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
        assert payload["keep_alive"] == -1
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


def test_router_preloads_ollama_once_and_keeps_it_loaded() -> None:
    OllamaProvider._preloaded.clear()
    requests: list[dict[str, object]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        requests.append(payload)
        if "messages" not in payload:
            return httpx.Response(200, json={"done": True})
        return httpx.Response(
            200,
            json={
                "model": "qwen3.5:4b",
                "message": {"content": "Local answer [1]"},
            },
        )

    try:
        provider = OllamaProvider(
            "http://ollama.test",
            "qwen3.5:4b",
            transport=httpx.MockTransport(handler),
        )
        router = ModelRouter([provider])
        messages = [{"role": "user", "content": "question"}]

        assert router.generate(messages, 1).content == "Local answer [1]"
        assert router.generate(messages, 1).content == "Local answer [1]"

        preload_requests = [request for request in requests if "messages" not in request]
        generation_requests = [request for request in requests if "messages" in request]
        assert len(preload_requests) == 1
        assert len(generation_requests) == 2
        assert preload_requests[0]["keep_alive"] == -1
        assert all(request["keep_alive"] == -1 for request in generation_requests)
    finally:
        OllamaProvider._preloaded.clear()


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


def test_router_falls_back_after_unexpected_provider_error() -> None:
    expected = ModelResponse(content="Fallback answer. [1]", provider="local", model="test")
    router = ModelRouter(
        [
            StubProvider("broken", error=RuntimeError("unexpected adapter failure")),
            StubProvider("local", response=expected),
        ]
    )

    assert router.generate([{"role": "user", "content": "question"}], 1) == expected


def test_gemini_adapter_uses_generate_content_and_reads_usage() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v1beta/models/gemini-test:generateContent"
        assert request.headers["x-goog-api-key"] == "test-key"
        payload = json.loads(request.content)
        assert payload["systemInstruction"]["parts"][0]["text"] == "system instruction"
        assert payload["contents"] == [
            {"role": "user", "parts": [{"text": "question"}]}
        ]
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {"content": {"parts": [{"text": "Gemini "}, {"text": "answer [1]"}]}}
                ],
                "usageMetadata": {"promptTokenCount": 11, "candidatesTokenCount": 6},
                "modelVersion": "gemini-test",
            },
        )

    provider = GeminiProvider(
        "test-key",
        "gemini-test",
        base_url="https://gemini.test/v1beta",
        transport=httpx.MockTransport(handler),
    )
    response = provider.generate(
        [
            {"role": "system", "content": "system instruction"},
            {"role": "user", "content": "question"},
        ]
    )

    assert response.content == "Gemini answer [1]"
    assert response.provider == "gemini"
    assert response.input_tokens == 11
    assert response.output_tokens == 6


def test_gemini_provider_is_selected_when_cloud_usage_is_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    configuration = Settings(
        _env_file=None,
        ai_provider_priority="gemini,ollama",
        gemini_api_key="test-key",
        gemini_model="gemini-test",
        ollama_base_url="http://ollama.test",
        ollama_model="test-model",
    )
    monkeypatch.setattr("app.services.ai_service.get_app_settings", lambda: configuration)

    service = create_answer_service(SettingsRead(cloud_usage_permission=True))

    assert [provider.name for provider in service.router.providers] == ["gemini", "ollama"]


def test_cloud_provider_with_key_and_no_model_uses_automatic_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    configuration = Settings(
        _env_file=None,
        ai_provider_priority="groq,ollama",
        groq_api_key="test-key",
        groq_model="",
        ollama_base_url="http://ollama.test",
        ollama_model="test-model",
    )
    monkeypatch.setattr("app.services.ai_service.get_app_settings", lambda: configuration)

    service = create_answer_service(SettingsRead(cloud_usage_permission=True))

    assert [provider.name for provider in service.router.providers] == ["groq", "ollama"]
    assert service.router.initial_errors == []
    assert service.router.providers[0].model == ""
    assert service.router.providers[0].model_resolver is not None


def test_router_reports_configuration_errors_when_no_provider_works() -> None:
    router = ModelRouter([], ["The groq model is not configured."])
    with pytest.raises(AIProviderError) as exc_info:
        router.generate([], 1)
    assert "The groq model is not configured." in str(exc_info.value)


def test_automatic_cloud_generation_resolves_model_before_chat(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    configuration = Settings(
        _env_file=None,
        ai_provider_priority="groq,ollama",
        groq_api_key="test-key",
        groq_model="",
        groq_base_url="https://groq.test/v1",
        ollama_base_url="",
        ollama_model="",
    )
    monkeypatch.setattr("app.services.ai_service.get_app_settings", lambda: configuration)
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.method == "GET" and request.url.path == "/v1/models":
            return httpx.Response(200, json={"data": [{"id": "free-chat", "free": True}]})
        if request.method == "POST" and request.url.path == "/v1/chat/completions":
            payload = json.loads(request.content)
            assert payload["model"] == "free-chat"
            return httpx.Response(
                200,
                json={"choices": [{"message": {"content": "Automatic answer [1]"}}]},
            )
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    service = create_answer_service(
        SettingsRead(cloud_usage_permission=True),
        transport=httpx.MockTransport(handler),
    )
    response = service.generate(
        "question",
        [{"title": "Source", "url": "https://example.com", "snippet": "Evidence"}],
    )

    assert response.model == "free-chat"
    assert [request.method for request in requests] == ["GET", "POST"]


def test_automatic_gemini_generation_uses_resolved_model(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    configuration = Settings(
        _env_file=None,
        ai_provider_priority="gemini,ollama",
        gemini_api_key="gemini-key",
        gemini_model="",
        gemini_base_url="https://gemini.test/v1beta",
        ollama_base_url="",
        ollama_model="",
    )
    monkeypatch.setattr("app.services.ai_service.get_app_settings", lambda: configuration)
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.method == "GET" and request.url.path == "/v1beta/models":
            assert request.headers["x-goog-api-key"] == "gemini-key"
            return httpx.Response(
                200,
                json={
                    "models": [
                        {
                            "name": "models/gemini-free",
                            "free": True,
                            "supportedGenerationMethods": ["generateContent"],
                            "inputTokenLimit": 1_000_000,
                            "outputTokenLimit": 8_000,
                        }
                    ]
                },
            )
        if request.method == "POST" and request.url.path == "/v1beta/models/gemini-free:generateContent":
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {"content": {"parts": [{"text": "Gemini automatic [1]"}]}}
                    ]
                },
            )
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    service = create_answer_service(
        SettingsRead(cloud_usage_permission=True),
        transport=httpx.MockTransport(handler),
    )
    response = service.generate(
        "question",
        [{"title": "Source", "url": "https://example.com", "snippet": "Evidence"}],
    )

    assert response.model == "gemini-free"
    assert [request.method for request in requests] == ["GET", "POST"]


def test_explicit_cloud_model_override_skips_automatic_discovery(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    configuration = Settings(
        _env_file=None,
        ai_provider_priority="groq,ollama",
        groq_api_key="test-key",
        groq_model="explicit-model",
        groq_base_url="https://groq.test/v1",
        ollama_base_url="",
        ollama_model="",
    )
    monkeypatch.setattr("app.services.ai_service.get_app_settings", lambda: configuration)

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        assert json.loads(request.content)["model"] == "explicit-model"
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "Explicit answer [1]"}}]},
        )

    service = create_answer_service(
        SettingsRead(cloud_usage_permission=True),
        transport=httpx.MockTransport(handler),
    )
    response = service.generate(
        "question",
        [{"title": "Source", "url": "https://example.com", "snippet": "Evidence"}],
    )

    assert response.model == "explicit-model"


def test_automatic_no_free_model_falls_back_without_paid_chat(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    configuration = Settings(
        _env_file=None,
        ai_provider_priority="groq,ollama",
        groq_api_key="test-key",
        groq_model="",
        groq_base_url="https://groq.test/v1",
        ollama_base_url="http://ollama.test",
        ollama_model="local-model",
        ollama_keep_alive=0,
    )
    monkeypatch.setattr("app.services.ai_service.get_app_settings", lambda: configuration)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "groq.test":
            assert request.method == "GET"
            return httpx.Response(
                200,
                json={"data": [{"id": "paid-chat", "pricing": {"prompt": "1", "completion": "1"}}]},
            )
        assert request.url.host == "ollama.test"
        assert request.method == "POST"
        return httpx.Response(
            200,
            json={
                "model": "local-model",
                "message": {"content": "Local fallback [1]"},
            },
        )

    service = create_answer_service(
        SettingsRead(cloud_usage_permission=True),
        transport=httpx.MockTransport(handler),
    )
    response = service.generate(
        "question",
        [{"title": "Source", "url": "https://example.com", "snippet": "Evidence"}],
    )

    assert response.provider == "ollama"


def test_all_cloud_free_quota_exhaustion_falls_back_to_ollama(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    configuration = Settings(
        _env_file=None,
        ai_provider_priority="groq,gemini,ollama",
        groq_api_key="groq-key",
        groq_model="",
        groq_base_url="https://groq.test/v1",
        gemini_api_key="gemini-key",
        gemini_model="",
        gemini_base_url="https://gemini.test/v1beta",
        ollama_base_url="http://ollama.test",
        ollama_model="local-model",
        ollama_keep_alive=0,
    )
    monkeypatch.setattr("app.services.ai_service.get_app_settings", lambda: configuration)
    requests: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append((request.method, request.url.path))
        if request.url.host == "groq.test":
            if request.method == "GET":
                return httpx.Response(
                    200, json={"data": [{"id": "groq-free", "free": True}]}
                )
            if request.method == "POST":
                return httpx.Response(429, json={"error": "quota exhausted"})
        if request.url.host == "gemini.test":
            if request.method == "GET":
                return httpx.Response(
                    200,
                    json={
                        "models": [
                            {
                                "name": "models/gemini-free",
                                "free": True,
                                "supportedGenerationMethods": ["generateContent"],
                            }
                        ]
                    },
                )
            if request.method == "POST":
                return httpx.Response(429, json={"error": "quota exhausted"})
        if request.url.host == "ollama.test":
            assert request.method == "POST"
            return httpx.Response(
                200,
                json={
                    "model": "local-model",
                    "message": {"content": "Local quota fallback [1]"},
                },
            )
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    service = create_answer_service(
        SettingsRead(cloud_usage_permission=True),
        transport=httpx.MockTransport(handler),
    )
    response = service.generate(
        "question",
        [{"title": "Source", "url": "https://example.com", "snippet": "Evidence"}],
    )

    assert response.provider == "ollama"
    assert response.model == "local-model"
    assert requests == [
        ("GET", "/v1/models"),
        ("POST", "/v1/chat/completions"),
        ("GET", "/v1beta/models"),
        ("POST", "/v1beta/models/gemini-free:generateContent"),
        ("POST", "/api/chat"),
    ]

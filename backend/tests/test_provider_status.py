from __future__ import annotations

import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.routes.providers import get_provider_status_transport
from app.core.config import Settings
from app.main import app
from app.schemas.settings import SettingsRead
from app.services.provider_status import check_provider_connections


def configuration(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "_env_file": None,
        "ollama_base_url": "",
        "groq_api_key": "",
        "groq_model": "",
        "gemini_api_key": "",
        "gemini_model": "",
        "openrouter_api_key": "",
        "openrouter_model": "",
        "cerebras_api_key": "",
        "cerebras_model": "",
    }
    values.update(overrides)
    return Settings(**values)


def workspace(**overrides: object) -> SettingsRead:
    values: dict[str, object] = {"cloud_usage_permission": True}
    values.update(overrides)
    return SettingsRead(**values)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("name", "base_url", "payload"),
    [
        ("groq", "https://groq.test/v1", {"data": [{"id": "groq-model"}]}),
        ("cerebras", "https://cerebras.test/v1", {"data": [{"id": "cerebras-model"}]}),
        ("openrouter", "https://openrouter.test/v1", {"data": [{"id": "openai/test"}]}),
    ],
)
async def test_cloud_status_uses_bearer_auth_and_supports_list_shape(
    name: str, base_url: str, payload: dict[str, object]
) -> None:
    settings = configuration(
        **{
            f"{name}_api_key": "test-secret",
            f"{name}_model": "configured-model",
            f"{name}_base_url": base_url,
        }
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        assert request.url.path == "/v1/models"
        assert request.headers["authorization"] == "Bearer test-secret"
        return httpx.Response(200, json=payload)

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == name)

    assert status.status == "connected"
    assert status.configured is True
    assert "test-secret" not in status.model_dump_json()


@pytest.mark.asyncio
async def test_gemini_status_uses_google_authentication_header() -> None:
    settings = configuration(
        gemini_api_key="gemini-secret",
        gemini_model="gemini-test",
        gemini_base_url="https://gemini.test/v1beta",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v1beta/models"
        assert request.headers["x-goog-api-key"] == "gemini-secret"
        assert "authorization" not in request.headers
        return httpx.Response(200, json={"models": [{"name": "models/gemini-test"}]})

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "gemini")

    assert status.status == "connected"
    assert status.model == "gemini-test"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("response_status", "expected"),
    [(401, "unauthorized"), (403, "unauthorized"), (429, "rate_limited"), (503, "unavailable")],
)
async def test_cloud_http_errors_are_safe_and_distinct(
    response_status: int, expected: str
) -> None:
    settings = configuration(
        groq_api_key="do-not-expose",
        groq_model="groq-model",
        groq_base_url="https://groq.test/v1",
    )

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(response_status, json={"error": "private provider detail"})

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "groq")

    assert status.status == expected
    assert "do-not-expose" not in status.model_dump_json()
    assert "private provider detail" not in status.message
    if expected == "rate_limited":
        assert "Remaining quota is not reported" in status.message


@pytest.mark.asyncio
async def test_incomplete_and_disabled_cloud_providers_do_not_call_out() -> None:
    settings = configuration(groq_model="groq-model")
    called = False

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200, json={"data": []})

    statuses = await check_provider_connections(
        settings, workspace(cloud_usage_permission=False), transport=httpx.MockTransport(handler)
    )
    groq = next(item for item in statuses if item.name == "groq")

    assert groq.status == "not_configured"
    assert called is False

    settings = configuration(
        groq_api_key="key", groq_model="model", groq_base_url="https://groq.test/v1"
    )
    statuses = await check_provider_connections(
        settings, workspace(cloud_usage_permission=False), transport=httpx.MockTransport(handler)
    )
    groq = next(item for item in statuses if item.name == "groq")
    assert groq.status == "not_enabled"
    assert called is False


@pytest.mark.asyncio
async def test_ollama_reports_installed_loaded_model_and_memory_usage() -> None:
    settings = configuration(
        ollama_base_url="http://ollama.test:11434",
        ollama_model="qwen3.5:4b",
    )
    paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        paths.append(request.url.path)
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "qwen3.5:4b"}]})
        if request.url.path == "/api/ps":
            return httpx.Response(
                200,
                json={
                    "models": [
                        {
                            "name": "qwen3.5:4b",
                            "size": 4_000_000_000,
                            "size_vram": 3_500_000_000,
                            "expires_at": "2026-12-24T12:00:00Z",
                        }
                    ]
                },
            )
        raise AssertionError(f"Unexpected request: {request.url}")

    statuses = await check_provider_connections(
        settings, workspace(default_model="auto"), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "ollama")

    assert status.status == "connected"
    assert status.installed is True
    assert status.loaded is True
    assert status.memory_bytes == 4_000_000_000
    assert status.memory_vram_bytes == 3_500_000_000
    assert status.expires_at is not None
    assert sorted(paths) == ["/api/ps", "/api/tags"]


@pytest.mark.asyncio
async def test_ollama_distinguishes_not_loaded_and_missing_model() -> None:
    settings = configuration(
        ollama_base_url="http://ollama.test:11434", ollama_model="qwen3.5"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "qwen3.5:latest"}]})
        return httpx.Response(200, json={"models": []})

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "ollama")
    assert status.status == "not_loaded"
    assert status.installed is True
    assert status.loaded is False

    def missing_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "other:latest"}]})
        return httpx.Response(200, json={"models": []})

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(missing_handler)
    )
    status = next(item for item in statuses if item.name == "ollama")
    assert status.status == "model_missing"
    assert status.installed is False


@pytest.mark.asyncio
async def test_ollama_network_and_invalid_response_fail_safely() -> None:
    settings = configuration(
        ollama_base_url="http://ollama.test:11434", ollama_model="qwen3.5:4b"
    )

    def unavailable_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline")

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(unavailable_handler)
    )
    status = next(item for item in statuses if item.name == "ollama")
    assert status.status == "unavailable"

    def invalid_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content="not json")

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(invalid_handler)
    )
    status = next(item for item in statuses if item.name == "ollama")
    assert status.status == "invalid_response"


@pytest.mark.asyncio
async def test_workspace_model_override_is_used_for_ollama() -> None:
    settings = configuration(
        ollama_base_url="http://ollama.test:11434", ollama_model="backend-model"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "workspace-model:latest"}]})
        return httpx.Response(200, json={"models": []})

    statuses = await check_provider_connections(
        settings, workspace(default_model="workspace-model"), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "ollama")
    assert status.model == "workspace-model"
    assert status.status == "not_loaded"


def test_provider_status_endpoint_returns_list_without_credentials(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = configuration(
        groq_api_key="endpoint-secret",
        groq_model="groq-model",
        groq_base_url="https://groq.test/v1",
    )
    monkeypatch.setattr("app.api.routes.providers.get_app_settings", lambda: settings)
    monkeypatch.setattr(
        "app.api.routes.providers.get_workspace_settings", lambda _db: workspace()
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "groq.test":
            return httpx.Response(200, json={"data": [{"id": "groq-model"}]})
        return httpx.Response(503, json={"error": "offline"})

    transport = httpx.MockTransport(handler)
    app.dependency_overrides[get_provider_status_transport] = lambda: transport
    try:
        response = client.get("/api/providers/status")
    finally:
        app.dependency_overrides.pop(get_provider_status_transport, None)

    assert response.status_code == 200
    payload = response.json()
    assert isinstance(payload, list)
    assert [item["name"] for item in payload] == ["groq", "gemini", "openrouter", "cerebras", "ollama"]
    assert next(item for item in payload if item["name"] == "groq")["status"] == "connected"
    assert "endpoint-secret" not in response.text
    assert json.dumps(payload).find("endpoint-secret") == -1


@pytest.mark.asyncio
async def test_automatic_cloud_status_selects_free_model_without_generation() -> None:
    settings = configuration(
        groq_api_key="automatic-secret",
        groq_model="",
        groq_base_url="https://groq.test/v1",
    )
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.method == "GET"
        assert request.url.path == "/v1/models"
        return httpx.Response(
            200,
            json={
                "data": [
                    {"id": "paid-chat", "pricing": {"prompt": "1", "completion": "1"}},
                    {"id": "free-chat", "free": True},
                ]
            },
        )

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "groq")

    assert status.status == "connected"
    assert status.configured is True
    assert status.automatic is True
    assert status.model == "free-chat"
    assert "remaining quota were not tested" in status.message
    assert [request.method for request in requests] == ["GET"]
    assert "automatic-secret" not in status.model_dump_json()


@pytest.mark.asyncio
async def test_automatic_cloud_status_reports_paid_only_catalog() -> None:
    settings = configuration(
        groq_api_key="automatic-secret",
        groq_model="",
        groq_base_url="https://groq.test/v1",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        return httpx.Response(
            200,
            json={"data": [{"id": "paid-chat", "pricing": {"prompt": "1", "completion": "1"}}]},
        )

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "groq")

    assert status.status == "unavailable"
    assert status.automatic is True
    assert status.model is None
    assert "No explicitly free chat model" in status.message
    assert "GROQ_MODEL" in status.message
    assert "automatic-secret" not in status.model_dump_json()


@pytest.mark.asyncio
async def test_automatic_openrouter_status_uses_account_catalog() -> None:
    settings = configuration(
        openrouter_api_key="openrouter-secret",
        openrouter_model="",
        openrouter_base_url="https://openrouter.test/v1",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        assert request.url.path == "/v1/models/user"
        assert request.headers["authorization"] == "Bearer openrouter-secret"
        return httpx.Response(
            200,
            json={"data": [{"id": "vendor/chat:free", "pricing": {"prompt": "0", "completion": "0"}}]},
        )

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "openrouter")

    assert status.status == "connected"
    assert status.model == "vendor/chat:free"
    assert status.automatic is True


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("response_status", "expected"),
    [(401, "unauthorized"), (429, "rate_limited"), (503, "unavailable")],
)
async def test_automatic_cloud_http_errors_remain_safe(
    response_status: int, expected: str
) -> None:
    settings = configuration(
        groq_api_key="automatic-secret",
        groq_model="",
        groq_base_url="https://groq.test/v1",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        return httpx.Response(response_status, json={"error": "private provider detail"})

    statuses = await check_provider_connections(
        settings, workspace(), transport=httpx.MockTransport(handler)
    )
    status = next(item for item in statuses if item.name == "groq")

    assert status.status == expected
    assert status.automatic is True
    assert "automatic-secret" not in status.model_dump_json()
    assert "private provider detail" not in status.message


@pytest.mark.asyncio
async def test_disabled_automatic_provider_does_not_call_catalog() -> None:
    settings = configuration(
        groq_api_key="automatic-secret",
        groq_model="",
        groq_base_url="https://groq.test/v1",
    )
    called = False

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200, json={"data": []})

    statuses = await check_provider_connections(
        settings,
        workspace(cloud_usage_permission=False),
        transport=httpx.MockTransport(handler),
    )
    status = next(item for item in statuses if item.name == "groq")

    assert status.status == "not_enabled"
    assert status.automatic is True
    assert called is False

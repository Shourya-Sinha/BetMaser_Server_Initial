from __future__ import annotations

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.routes.search import get_search_status_transport
from app.core.config import Settings
from app.main import app
from app.schemas.settings import SettingsRead
from app.services.search_service import SearXNGSearchAdapter


def test_searxng_status_probes_json_search_without_saving_results() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        assert request.url.path == "/search"
        assert request.url.params["q"] == "NOVA AI connectivity check"
        assert request.url.params["format"] == "json"
        assert request.url.params["limit"] == "1"
        return httpx.Response(200, json={"results": [{"url": "https://example.com"}]})

    adapter = SearXNGSearchAdapter(
        "http://searxng.test", transport=httpx.MockTransport(handler)
    )
    status = adapter.check_status()

    assert status.status == "connected"
    assert status.enabled is True
    assert status.result_count == 1
    assert "working" in status.message


@pytest.mark.parametrize(
    ("response", "expected"),
    [
        (httpx.Response(429, json={"error": "limited"}), "rate_limited"),
        (httpx.Response(401, json={"error": "secret"}), "unauthorized"),
        (httpx.Response(503, json={"error": "offline"}), "unavailable"),
        (httpx.Response(200, json={"results": "not-a-list"}), "invalid_response"),
        (httpx.Response(200, json={"results": []}), "no_results"),
    ],
)
def test_searxng_status_maps_provider_failures_safely(
    response: httpx.Response, expected: str
) -> None:
    adapter = SearXNGSearchAdapter(
        "http://searxng.test",
        transport=httpx.MockTransport(lambda _request: response),
    )

    status = adapter.check_status()

    assert status.status == expected
    assert "secret" not in status.message
    assert "limited" not in status.message


def test_searxng_status_network_failure_is_safe() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline")

    adapter = SearXNGSearchAdapter(
        "http://searxng.test", transport=httpx.MockTransport(handler)
    )

    assert adapter.check_status().status == "unavailable"


def test_search_status_endpoint_uses_backend_transport(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    configuration = Settings(
        _env_file=None,
        searxng_base_url="http://searxng.test",
        search_timeout_seconds=5,
    )
    monkeypatch.setattr("app.api.routes.search.get_app_settings", lambda: configuration)

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "searxng.test"
        return httpx.Response(200, json={"results": [{"url": "https://example.com"}]})

    transport = httpx.MockTransport(handler)
    app.dependency_overrides[get_search_status_transport] = lambda: transport
    try:
        response = client.get("/api/search/status")
    finally:
        app.dependency_overrides.pop(get_search_status_transport, None)

    assert response.status_code == 200
    assert response.json()["status"] == "connected"
    assert response.json()["result_count"] == 1


def test_search_status_endpoint_reports_disabled_without_calling_out(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        "app.api.routes.search.get_workspace_settings",
        lambda _db: SettingsRead(search_provider="disabled"),
    )

    def handler(_request: httpx.Request) -> httpx.Response:
        raise AssertionError("Disabled SearXNG must not be called")

    transport = httpx.MockTransport(handler)
    app.dependency_overrides[get_search_status_transport] = lambda: transport
    try:
        response = client.get("/api/search/status")
    finally:
        app.dependency_overrides.pop(get_search_status_transport, None)

    assert response.status_code == 200
    assert response.json()["status"] == "disabled"
    assert response.json()["enabled"] is False

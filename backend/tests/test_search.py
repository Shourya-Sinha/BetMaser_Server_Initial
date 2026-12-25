from __future__ import annotations

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.routes.search import get_search_adapter
from app.main import app
from app.services.search_service import SearXNGSearchAdapter, SearchProviderError


class StubAdapter:
    def search(self, query: str, limit: int, region: str, language: str):
        return [
            {
                "url": "https://example.com/iron-man",
                "title": "Iron Man film cast",
                "domain": "example.com",
                "snippet": "A real retrieved result for the query.",
                "engine": "stub",
                "score": 0.9,
            }
        ]


def test_search_is_saved_with_conversation(client: TestClient) -> None:
    created = client.post("/api/conversations", json={"title": "Iron Man research"})
    conversation_id = created.json()["id"]
    app.dependency_overrides[get_search_adapter] = lambda: StubAdapter()

    response = client.post(
        "/api/search",
        json={"conversation_id": conversation_id, "query": "who acts in Iron Man"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["query"] == "who acts in Iron Man"
    assert body["sources"][0]["url"] == "https://example.com/iron-man"
    fetched = client.get(f"/api/conversations/{conversation_id}")
    assert fetched.status_code == 200
    assert fetched.json()["searches"][0]["sources"][0]["title"] == "Iron Man film cast"


def test_searxng_adapter_validates_and_deduplicates_results() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["q"] == "Iron Man"
        assert request.url.params["format"] == "json"
        return httpx.Response(
            200,
            json={
                "results": [
                    {"title": "First", "url": "https://example.com/story#top", "content": "One"},
                    {"title": "Duplicate", "url": "https://example.com/story", "content": "Two"},
                    {"title": "Unsafe", "url": "javascript:alert(1)"},
                    {"title": "Second", "url": "http://example.org/other", "content": "Three"},
                ]
            },
        )

    adapter = SearXNGSearchAdapter(
        "http://searxng.test", transport=httpx.MockTransport(handler)
    )
    results = adapter.search("Iron Man", limit=5)

    assert [result["url"] for result in results] == [
        "https://example.com/story",
        "http://example.org/other",
    ]
    assert results[0]["title"] == "First"


def test_search_provider_failure_is_safe(client: TestClient) -> None:
    class FailingAdapter:
        def search(self, **kwargs):
            raise SearchProviderError("The search provider is unavailable.")

    created = client.post("/api/conversations", json={"title": "Offline search"})
    conversation_id = created.json()["id"]
    app.dependency_overrides[get_search_adapter] = lambda: FailingAdapter()

    response = client.post(
        "/api/search",
        json={"conversation_id": conversation_id, "query": "test"},
    )

    assert response.status_code == 502
    assert response.json()["detail"] == "The search provider is unavailable."
    assert client.get(f"/api/conversations/{conversation_id}").json()["searches"] == []


def test_adapter_rejects_unsafe_provider_urls() -> None:
    with pytest.raises(SearchProviderError):
        SearXNGSearchAdapter("file:///tmp/searxng")


def test_adapter_rejects_invalid_provider_response() -> None:
    adapter = SearXNGSearchAdapter(
        "http://searxng.test",
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"results": "bad"})),
    )
    with pytest.raises(SearchProviderError):
        adapter.search("test", limit=5)

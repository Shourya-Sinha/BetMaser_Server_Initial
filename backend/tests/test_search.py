from __future__ import annotations

import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.routes.search import get_answer_service, get_search_adapter
from app.main import app
from app.services.ai_providers import AIProviderError, ModelResponse
from app.services.search_service import SearXNGSearchAdapter, SearchProviderError


class StubAdapter:
    calls: list[dict] = []

    def search(self, query: str, limit: int, region: str, language: str):
        type(self).calls.append(
            {"query": query, "limit": limit, "region": region, "language": language}
        )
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


class StubAnswerService:
    def generate(self, query: str, results: list[dict]):
        return ModelResponse(
            content="The retrieved cast information identifies the lead actor. [1]",
            provider="stub",
            model="test-model",
            input_tokens=20,
            output_tokens=12,
        )


def test_search_is_saved_with_conversation(client: TestClient) -> None:
    StubAdapter.calls = []
    created = client.post("/api/conversations", json={"title": "Iron Man research"})
    conversation_id = created.json()["id"]
    app.dependency_overrides[get_search_adapter] = lambda: StubAdapter()
    app.dependency_overrides[get_answer_service] = lambda: StubAnswerService()

    response = client.post(
        "/api/search",
        json={
            "conversation_id": conversation_id,
            "query": "who acts in Iron Man",
            "language": "hi",
        },
    )

    assert response.status_code == 201
    assert StubAdapter.calls[-1]["language"] == "hi"
    body = response.json()
    assert body["query"] == "who acts in Iron Man"
    assert body["sources"][0]["url"] == "https://example.com/iron-man"
    assert body["answer"]["content"].endswith("[1]")
    assert body["answer"]["provider"] == "stub"
    fetched = client.get(f"/api/conversations/{conversation_id}")
    assert fetched.status_code == 200
    assert fetched.json()["searches"][0]["sources"][0]["title"] == "Iron Man film cast"


def test_search_stream_emits_real_progress_stages(client: TestClient) -> None:
    created = client.post("/api/conversations", json={"title": "Streaming research"})
    conversation_id = created.json()["id"]
    app.dependency_overrides[get_search_adapter] = lambda: StubAdapter()
    app.dependency_overrides[get_answer_service] = lambda: StubAnswerService()

    with client.stream(
        "POST",
        "/api/search/stream",
        json={"conversation_id": conversation_id, "query": "Iron Man"},
    ) as response:
        assert response.status_code == 200
        payload = "".join(response.iter_text())

    events = [
        json.loads(line.removeprefix("data: "))
        for line in payload.splitlines()
        if line.startswith("data: ")
    ]
    assert [event["stage"] for event in events] == [
        "search_started",
        "citations_preparing",
        "ai_started",
        "completed",
    ]
    assert events[1]["source_count"] == 1
    assert events[1]["search"]["sources"][0]["url"] == "https://example.com/iron-man"
    assert events[-1]["search"]["answer"]["content"].endswith("[1]")
    assert events[-1]["message"] == "AI summarization finished. Answer ready."


def test_answer_failure_preserves_real_search_results(client: TestClient) -> None:
    class FailingAnswerService:
        def generate(self, query: str, results: list[dict]):
            raise AIProviderError("No AI provider is configured.")

    created = client.post("/api/conversations", json={"title": "Answer fallback"})
    conversation_id = created.json()["id"]
    app.dependency_overrides[get_search_adapter] = lambda: StubAdapter()
    app.dependency_overrides[get_answer_service] = lambda: FailingAnswerService()

    response = client.post(
        "/api/search",
        json={"conversation_id": conversation_id, "query": "Iron Man"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["answer"] is None
    assert body["answer_error"] == "No AI provider is configured."
    assert body["sources"][0]["url"] == "https://example.com/iron-man"
    saved = client.get(f"/api/conversations/{conversation_id}").json()["searches"][0]
    assert saved["answer_error"] == "No AI provider is configured."


def test_searxng_adapter_validates_and_deduplicates_results() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["q"] == "Iron Man"
        assert request.url.params["lang"] == "hi"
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
    results = adapter.search("Iron Man", limit=5, language="hi")

    assert [result["url"] for result in results] == [
        "https://example.com/story",
        "http://example.org/other",
    ]
    assert results[0]["title"] == "First"


def test_search_rejects_unknown_language(client: TestClient) -> None:
    response = client.post(
        "/api/search",
        json={"conversation_id": "conversation-1", "query": "test", "language": "fr"},
    )

    assert response.status_code == 422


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

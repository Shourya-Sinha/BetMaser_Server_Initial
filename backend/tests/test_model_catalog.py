from __future__ import annotations

import httpx
import pytest

from app.services.model_catalog import (
    ModelCatalogError,
    fetch_free_cloud_model,
    select_free_chat_model,
)


def test_selects_zero_cost_before_explicit_free_and_skips_paid_models() -> None:
    entries = [
        {"id": "paid-chat", "pricing": {"prompt": "0.1", "completion": "0.2"}},
        {"id": "unknown-chat"},
        {"id": "flagged-chat", "free": True},
        {
            "id": "zero-chat",
            "pricing": {"prompt": "0", "completion": "0", "request": "0"},
        },
        {"id": "embedding-free", "free": True},
    ]

    assert select_free_chat_model("groq", entries) == "zero-chat"


def test_openrouter_free_variant_requires_no_conflicting_price() -> None:
    entries = [
        {
            "id": "paid-variant:free",
            "architecture": {"modality": "text->text"},
            "pricing": {"prompt": "1", "completion": "0"},
        },
        {
            "id": "free-variant:free",
            "architecture": {"modality": "text->text"},
            "pricing": {"prompt": "0", "completion": "0"},
        },
    ]

    assert select_free_chat_model("openrouter", entries) == "free-variant:free"


def test_unknown_pricing_and_non_chat_models_are_not_selected() -> None:
    entries = [
        {"id": "unknown-chat"},
        {"id": "whisper-free", "free": True},
        {
            "id": "embed-content",
            "free": True,
            "supportedGenerationMethods": ["embedContent"],
        },
        {
            "id": "paid-flagged",
            "free": True,
            "pricing": {"prompt": "0", "completion": "0.01"},
        },
    ]

    assert select_free_chat_model("groq", entries) is None


def test_gemini_requires_explicit_chat_capability_metadata() -> None:
    entries = [
        {"name": "models/gemini-unknown", "free": True},
        {
            "name": "models/gemini-chat",
            "free": True,
            "supportedGenerationMethods": ["generateContent"],
        },
    ]

    assert select_free_chat_model("gemini", entries) == "gemini-chat"


def test_fetch_uses_get_catalog_and_returns_exact_model_id() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.method == "GET"
        assert request.url.path == "/v1/models"
        assert request.headers["authorization"] == "Bearer test-secret"
        return httpx.Response(
            200,
            json={"data": [{"id": "free-chat", "free": True}]},
        )

    selected = fetch_free_cloud_model(
        "groq",
        "https://groq.test/v1/",
        "test-secret",
        transport=httpx.MockTransport(handler),
    )

    assert selected == "free-chat"
    assert len(requests) == 1
    assert "test-secret" not in selected


def test_openrouter_automatic_mode_uses_account_catalog() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v1/models/user"
        assert request.url.params.get("limit") is None
        return httpx.Response(
            200,
            json={
                "data": [
                    {
                        "id": "vendor/chat:free",
                        "pricing": {"prompt": "0", "completion": "0"},
                    }
                ]
            },
        )

    selected = fetch_free_cloud_model(
        "openrouter",
        "https://openrouter.test/v1",
        "test-secret",
        transport=httpx.MockTransport(handler),
    )

    assert selected == "vendor/chat:free"


def test_no_safe_free_model_is_a_safe_error() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"data": [{"id": "paid-chat", "pricing": {"prompt": "1", "completion": "1"}}]},
        )

    with pytest.raises(ModelCatalogError) as exc_info:
        fetch_free_cloud_model(
            "groq",
            "https://groq.test/v1",
            "do-not-expose",
            transport=httpx.MockTransport(handler),
        )

    assert exc_info.value.kind == "no_free_model"
    assert "GROQ_MODEL" in str(exc_info.value)
    assert "do-not-expose" not in str(exc_info.value)

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from urllib.parse import urldefrag, urlparse

import httpx
from sqlalchemy.orm import Session

from app.models.conversation import Conversation
from app.models.search import SearchQuery, Source
from app.schemas.search import (
    AIAnswerRead,
    SearchConnectionStatus,
    SearchQueryRead,
    SearchStatusRead,
    SourceRead,
)


class SearchProviderError(Exception):
    """A safe, user-facing search provider failure."""


def _clean_text(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return " ".join(value.split())


class SearXNGSearchAdapter:
    """Retrieve real results from a configured SearXNG JSON endpoint."""

    def __init__(
        self,
        base_url: str,
        timeout_seconds: float = 10.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        parsed = urlparse(base_url)
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.netloc
            or parsed.username is not None
            or parsed.password is not None
            or parsed.query
            or parsed.fragment
        ):
            raise SearchProviderError("The SearXNG URL is not configured correctly.")
        self.base_url = base_url.rstrip("/")
        self.timeout_seconds = timeout_seconds
        self.transport = transport

    def check_status(self) -> SearchStatusRead:
        """Probe the same JSON search path used by research, without saving results."""
        try:
            with httpx.Client(
                timeout=min(self.timeout_seconds, 5.0),
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                response = client.get(
                    f"{self.base_url}/search",
                    params={
                        "q": "NOVA AI connectivity check",
                        "format": "json",
                        "limit": 1,
                    },
                    headers={"Accept": "application/json", "User-Agent": "NOVA-AI/0.1"},
                )
        except (httpx.HTTPError, ValueError, UnicodeError):
            return self._status("unavailable", "Could not reach SearXNG from the backend.")

        if response.status_code == 429:
            return self._status("rate_limited", "SearXNG rate limit was reached (HTTP 429).")
        if response.status_code in {401, 403}:
            return self._status(
                "unauthorized",
                f"SearXNG rejected the request (HTTP {response.status_code}). Check its authentication/proxy configuration.",
            )
        if not 200 <= response.status_code < 300:
            return self._status(
                "unavailable", f"SearXNG returned HTTP {response.status_code}."
            )
        try:
            payload = response.json()
        except (TypeError, ValueError):
            return self._invalid_status()
        if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
            return self._invalid_status()

        result_count = len(payload["results"])
        if result_count == 0:
            return self._status(
                "no_results",
                "SearXNG returned valid JSON, but no results. Check its upstream search engines.",
                result_count=0,
            )
        noun = "result" if result_count == 1 else "results"
        return self._status(
            "connected",
            f"SearXNG is working and returned valid search JSON ({result_count} {noun}).",
            result_count=result_count,
        )

    def _invalid_status(self) -> SearchStatusRead:
        return self._status(
            "invalid_response",
            "SearXNG returned an unreadable response. Enable JSON output in its settings.",
        )

    def _status(
        self,
        status: SearchConnectionStatus,
        message: str,
        result_count: int | None = None,
    ) -> SearchStatusRead:
        return SearchStatusRead(
            status=status,
            enabled=True,
            message=message,
            checked_at=datetime.now(timezone.utc),
            result_count=result_count,
        )

    def search(
        self,
        query: str,
        limit: int,
        region: str = "us",
        language: str = "en",
    ) -> list[dict[str, Any]]:
        params: dict[str, str | int] = {
            "q": query,
            "format": "json",
            "limit": limit,
            "language": language,
        }
        if region:
            params["region"] = region

        try:
            with httpx.Client(
                timeout=self.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                response = client.get(
                    f"{self.base_url}/search",
                    params=params,
                    headers={"Accept": "application/json", "User-Agent": "NOVA-AI/0.1"},
                )
                if response.status_code == 429:
                    raise SearchProviderError("The search provider rate limit was reached. Try again later.")
                response.raise_for_status()
                payload = response.json()
        except SearchProviderError:
            raise
        except (httpx.HTTPError, ValueError) as exc:
            raise SearchProviderError(
                "The search provider is unavailable or returned an invalid response."
            ) from exc

        if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
            raise SearchProviderError("The search provider returned an invalid response.")

        results: list[dict[str, Any]] = []
        seen_urls: set[str] = set()
        for item in payload["results"]:
            if not isinstance(item, dict):
                continue
            raw_url = item.get("url")
            if not isinstance(raw_url, str):
                continue
            parsed_url = urlparse(raw_url)
            if (
                parsed_url.scheme not in {"http", "https"}
                or not parsed_url.netloc
                or parsed_url.username is not None
                or parsed_url.password is not None
            ):
                continue
            normalized_url = urldefrag(raw_url)[0]
            if len(normalized_url) > 2048 or normalized_url in seen_urls:
                continue
            seen_urls.add(normalized_url)

            domain = parsed_url.netloc.lower()
            title = _clean_text(item.get("title")) or domain
            snippet = _clean_text(item.get("content") or item.get("snippet"))
            engine = _clean_text(item.get("engine")) or None
            raw_score = item.get("score")
            score = (
                float(raw_score)
                if isinstance(raw_score, (int, float)) and not isinstance(raw_score, bool)
                else None
            )
            results.append(
                {
                    "url": normalized_url,
                    "title": title[:500],
                    "domain": domain[:255],
                    "snippet": snippet,
                    "engine": engine[:100] if engine else None,
                    "score": score,
                }
            )
            if len(results) >= limit:
                break
        return results


def read_search(search: SearchQuery) -> SearchQueryRead:
    answer = None
    if (
        search.answer_content
        and search.answer_provider
        and search.answer_model
        and search.answer_created_at
    ):
        answer = AIAnswerRead(
            content=search.answer_content,
            provider=search.answer_provider,
            model=search.answer_model,
            input_tokens=search.answer_input_tokens,
            output_tokens=search.answer_output_tokens,
            created_at=search.answer_created_at,
        )
    return SearchQueryRead(
        id=search.id,
        query=search.query,
        provider=search.provider,
        created_at=search.created_at,
        sources=[
            SourceRead(
                id=source.id,
                url=source.url,
                title=source.title,
                domain=source.domain,
                snippet=source.snippet,
                engine=source.engine,
                score=source.score,
                retrieved_at=source.retrieved_at,
            )
            for source in search.sources
        ],
        answer=answer,
        answer_error=search.answer_error,
    )


def save_search(
    db: Session,
    conversation: Conversation,
    query: str,
    provider: str,
    results: list[dict[str, Any]],
) -> SearchQuery:
    search = SearchQuery(
        conversation_id=conversation.id,
        query=query,
        provider=provider,
    )
    for result in results:
        search.sources.append(Source(**result))
    conversation.updated_at = datetime.now(timezone.utc)
    db.add(search)
    db.commit()
    db.refresh(search)
    return search

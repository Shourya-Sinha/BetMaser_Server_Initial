from __future__ import annotations

import json
import logging
from collections.abc import Generator
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings as get_app_settings
from app.database.session import get_db
from app.models.conversation import Conversation
from app.schemas.search import (
    SearchConnectionStatus,
    SearchQueryRead,
    SearchRequest,
    SearchStatusRead,
)
from app.schemas.settings import SettingsRead
from app.services import conversation_service
from app.services.ai_providers import AIProviderError
from app.services.ai_service import (
    AnswerService,
    create_answer_service,
    save_answer,
    save_answer_error,
)
from app.services.search_service import (
    SearXNGSearchAdapter,
    SearchProviderError,
    read_search,
    save_search,
)
from app.services.settings_service import get_settings as get_workspace_settings


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/search", tags=["search"])

SearchEvent = dict[str, Any]
SearchEventGenerator = Generator[SearchEvent, None, SearchQueryRead]


def get_search_adapter() -> SearXNGSearchAdapter:
    configuration = get_app_settings()
    try:
        return SearXNGSearchAdapter(
            configuration.searxng_base_url,
            configuration.search_timeout_seconds,
        )
    except SearchProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


def get_answer_service(db: Session = Depends(get_db)) -> AnswerService:
    return create_answer_service(get_workspace_settings(db))


def get_search_status_transport() -> httpx.BaseTransport | None:
    """Override only in tests; production uses the real HTTP transport."""
    return None


def _search_status(
    status: SearchConnectionStatus,
    message: str,
    *,
    enabled: bool = True,
) -> SearchStatusRead:
    return SearchStatusRead(
        status=status,
        enabled=enabled,
        message=message,
        checked_at=datetime.now(timezone.utc),
    )


@router.get("/status", response_model=SearchStatusRead)
def search_status(
    db: Session = Depends(get_db),
    transport: httpx.BaseTransport | None = Depends(get_search_status_transport),
) -> SearchStatusRead:
    workspace_settings = get_workspace_settings(db)
    if workspace_settings.search_provider != "searxng":
        return _search_status(
            "disabled",
            "SearXNG is disabled. Enable it in Settings and save before checking.",
            enabled=False,
        )
    configuration = get_app_settings()
    try:
        adapter = SearXNGSearchAdapter(
            configuration.searxng_base_url,
            configuration.search_timeout_seconds,
            transport=transport,
        )
    except SearchProviderError as exc:
        return _search_status("not_configured", str(exc), enabled=False)
    return adapter.check_status()


def _get_search_context(
    db: Session, payload: SearchRequest
) -> tuple[SettingsRead, Conversation]:
    workspace_settings = get_workspace_settings(db)
    if workspace_settings.search_provider != "searxng":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The selected search provider is not configured. Enable SearXNG in Settings.",
        )

    conversation = conversation_service.get_conversation(db, payload.conversation_id)
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    return workspace_settings, conversation


def _search_events(
    db: Session,
    payload: SearchRequest,
    adapter: SearXNGSearchAdapter,
    answer_service: AnswerService,
    workspace_settings: SettingsRead,
    conversation: Conversation,
) -> SearchEventGenerator:
    """Run the real search workflow and yield events at its actual boundaries."""
    yield {
        "stage": "search_started",
        "message": "Starting online search…",
    }
    try:
        results = adapter.search(
            query=payload.query,
            limit=payload.limit or workspace_settings.search_result_limit,
            region=workspace_settings.region,
            language=payload.language or workspace_settings.language,
        )
    except SearchProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    search = save_search(
        db=db,
        conversation=conversation,
        query=payload.query,
        provider=workspace_settings.search_provider,
        results=results,
    )
    yield {
        "stage": "citations_preparing",
        "message": "Online search complete. Preparing citations…",
        "search": read_search(search).model_dump(mode="json"),
        "source_count": len(results),
    }
    yield {
        "stage": "ai_started",
        "message": "AI summarization started…",
    }
    try:
        response = answer_service.generate(payload.query, results)
    except AIProviderError as exc:
        save_answer_error(db, search, str(exc))
    else:
        save_answer(db, search, response)
    return read_search(search)


def _consume_search_events(events: SearchEventGenerator) -> SearchQueryRead:
    """Consume progress internally for the existing JSON endpoint."""
    while True:
        try:
            next(events)
        except StopIteration as stop:
            return stop.value


def _sse(event: SearchEvent) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


def _stream_events(events: SearchEventGenerator) -> Generator[str, None, None]:
    """Translate workflow events and its return value into server-sent events."""
    while True:
        try:
            event = next(events)
        except StopIteration as stop:
            result = stop.value
            message = (
                "AI summarization finished without an answer. Real search results are available."
                if result.answer_error and not result.answer
                else "AI summarization finished. Answer ready."
            )
            yield _sse(
                {
                    "stage": "completed",
                    "message": message,
                    "search": result.model_dump(mode="json"),
                }
            )
            return
        except HTTPException as exc:
            detail = exc.detail if isinstance(exc.detail, str) else "The search could not be completed."
            yield _sse({"stage": "error", "message": detail, "status_code": exc.status_code})
            return
        except Exception:
            logger.exception("Search stream failed")
            yield _sse(
                {
                    "stage": "error",
                    "message": "The search could not be completed. Check the backend logs and try again.",
                    "status_code": 500,
                }
            )
            return
        yield _sse(event)


@router.post("/stream", response_model=None)
def search_web_stream(
    payload: SearchRequest,
    db: Session = Depends(get_db),
    adapter: SearXNGSearchAdapter = Depends(get_search_adapter),
    answer_service: AnswerService = Depends(get_answer_service),
) -> StreamingResponse:
    workspace_settings, conversation = _get_search_context(db, payload)
    events = _search_events(
        db=db,
        payload=payload,
        adapter=adapter,
        answer_service=answer_service,
        workspace_settings=workspace_settings,
        conversation=conversation,
    )
    return StreamingResponse(
        _stream_events(events),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("", response_model=SearchQueryRead, status_code=status.HTTP_201_CREATED)
def search_web(
    payload: SearchRequest,
    db: Session = Depends(get_db),
    adapter: SearXNGSearchAdapter = Depends(get_search_adapter),
    answer_service: AnswerService = Depends(get_answer_service),
) -> SearchQueryRead:
    workspace_settings, conversation = _get_search_context(db, payload)
    events = _search_events(
        db=db,
        payload=payload,
        adapter=adapter,
        answer_service=answer_service,
        workspace_settings=workspace_settings,
        conversation=conversation,
    )
    return _consume_search_events(events)

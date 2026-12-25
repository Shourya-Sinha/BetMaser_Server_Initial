from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings as get_app_settings
from app.database.session import get_db
from app.schemas.search import SearchQueryRead, SearchRequest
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


router = APIRouter(prefix="/search", tags=["search"])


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


@router.post("", response_model=SearchQueryRead, status_code=status.HTTP_201_CREATED)
def search_web(
    payload: SearchRequest,
    db: Session = Depends(get_db),
    adapter: SearXNGSearchAdapter = Depends(get_search_adapter),
    answer_service: AnswerService = Depends(get_answer_service),
) -> SearchQueryRead:
    workspace_settings = get_workspace_settings(db)
    if workspace_settings.search_provider != "searxng":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The selected search provider is not configured. Enable SearXNG in Settings.",
        )

    conversation = conversation_service.get_conversation(db, payload.conversation_id)
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    try:
        results = adapter.search(
            query=payload.query,
            limit=payload.limit or workspace_settings.search_result_limit,
            region=workspace_settings.region,
            language=workspace_settings.language,
        )
    except SearchProviderError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    search = save_search(
        db=db,
        conversation=conversation,
        query=payload.query,
        provider=workspace_settings.search_provider,
        results=results,
    )
    try:
        response = answer_service.generate(payload.query, results)
    except AIProviderError as exc:
        save_answer_error(db, search, str(exc))
    else:
        save_answer(db, search, response)
    return read_search(search)

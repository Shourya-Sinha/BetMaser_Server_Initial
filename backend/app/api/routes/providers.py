from __future__ import annotations

import httpx
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import get_settings as get_app_settings
from app.database.session import get_db
from app.schemas.provider import ProviderStatusRead
from app.services.provider_status import check_provider_connections
from app.services.settings_service import get_settings as get_workspace_settings


router = APIRouter(prefix="/providers", tags=["providers"])


def get_provider_status_transport() -> httpx.BaseTransport | None:
    """Override only in tests; production uses the real HTTP transport."""
    return None


@router.get("/status", response_model=list[ProviderStatusRead])
async def provider_status(
    db: Session = Depends(get_db),
    transport: httpx.BaseTransport | None = Depends(get_provider_status_transport),
) -> list[ProviderStatusRead]:
    workspace_settings = get_workspace_settings(db)
    return await check_provider_connections(
        get_app_settings(), workspace_settings, transport=transport
    )

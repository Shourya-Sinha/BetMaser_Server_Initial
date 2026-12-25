from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.schemas.settings import SettingsRead, SettingsUpdate
from app.services.settings_service import get_settings, update_settings


router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("", response_model=SettingsRead)
def read_settings(db: Session = Depends(get_db)) -> SettingsRead:
    return get_settings(db)


@router.put("", response_model=SettingsRead)
def replace_settings(
    payload: SettingsRead, db: Session = Depends(get_db)
) -> SettingsRead:
    changes = SettingsUpdate.model_validate(payload.model_dump())
    return update_settings(db, changes)


@router.patch("", response_model=SettingsRead)
def patch_settings(
    payload: SettingsUpdate, db: Session = Depends(get_db)
) -> SettingsRead:
    return update_settings(db, payload)

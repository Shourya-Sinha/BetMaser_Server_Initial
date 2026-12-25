from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.application_setting import ApplicationSetting
from app.schemas.settings import SettingsRead, SettingsUpdate


SETTINGS_KEY = "local"


def get_settings(db: Session) -> SettingsRead:
    row = db.get(ApplicationSetting, SETTINGS_KEY)
    if row is None:
        row = ApplicationSetting(
            key=SETTINGS_KEY,
            value=SettingsRead().model_dump(mode="json"),
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return SettingsRead.model_validate(row.value)


def update_settings(db: Session, changes: SettingsUpdate) -> SettingsRead:
    current = get_settings(db)
    values = current.model_dump()
    values.update(changes.model_dump(exclude_unset=True, exclude_none=True))
    validated = SettingsRead.model_validate(values)
    row = db.get(ApplicationSetting, SETTINGS_KEY)
    if row is None:  # Defensive: get_settings normally creates the row.
        row = ApplicationSetting(key=SETTINGS_KEY, value=validated.model_dump(mode="json"))
        db.add(row)
    else:
        row.value = validated.model_dump(mode="json")
        row.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return SettingsRead.model_validate(row.value)

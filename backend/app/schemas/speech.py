from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class SpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20000)

    @field_validator("text")
    @classmethod
    def text_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Speech text cannot be blank")
        return value


class SpeechHealthRead(BaseModel):
    status: str
    available: bool
    voice: str
    message: str
    checked_at: datetime

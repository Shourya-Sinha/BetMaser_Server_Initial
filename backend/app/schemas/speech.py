from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


SpeechLanguage = Literal["en", "hi"]


class SpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20000)
    language: SpeechLanguage = "en"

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

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


SearchConnectionStatus = Literal[
    "connected",
    "no_results",
    "disabled",
    "not_configured",
    "unavailable",
    "unauthorized",
    "rate_limited",
    "invalid_response",
]


class SearchStatusRead(BaseModel):
    provider: str = "searxng"
    status: SearchConnectionStatus
    enabled: bool
    message: str
    checked_at: datetime
    result_count: int | None = None


class SourceRead(BaseModel):
    id: int
    url: str
    title: str
    domain: str
    snippet: str
    engine: str | None = None
    score: float | None = None
    retrieved_at: datetime


class SourceBlockRead(BaseModel):
    kind: Literal["heading", "paragraph", "list", "quote"]
    text: str = ""
    level: int | None = None
    items: list[str] = Field(default_factory=list)


class SourceContentRead(BaseModel):
    id: int
    url: str
    title: str
    domain: str
    content: str
    truncated: bool = False
    blocks: list[SourceBlockRead] = Field(default_factory=list)


class AIAnswerRead(BaseModel):
    content: str
    provider: str
    model: str
    input_tokens: int | None = None
    output_tokens: int | None = None
    created_at: datetime


class SearchQueryRead(BaseModel):
    id: int
    query: str
    provider: str
    created_at: datetime
    sources: list[SourceRead] = Field(default_factory=list)
    answer: AIAnswerRead | None = None
    answer_error: str | None = None


class SearchRequest(BaseModel):
    conversation_id: str = Field(min_length=1, max_length=36)
    query: str = Field(min_length=1, max_length=1000)
    limit: int | None = Field(default=None, ge=1, le=20)
    language: Literal["en", "hi"] | None = None

    @field_validator("query")
    @classmethod
    def query_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Search query cannot be blank")
        return value

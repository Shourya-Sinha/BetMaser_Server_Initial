from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, Float, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base

if TYPE_CHECKING:
    from app.models.conversation import Conversation


class SearchQuery(Base):
    __tablename__ = "search_queries"
    __table_args__ = (Index("ix_search_queries_conversation_created", "conversation_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[str] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    query: Mapped[str] = mapped_column(String(1000), nullable=False)
    provider: Mapped[str] = mapped_column(String(80), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    answer_content: Mapped[str | None] = mapped_column(Text, nullable=True)
    answer_provider: Mapped[str | None] = mapped_column(String(100), nullable=True)
    answer_model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    answer_input_tokens: Mapped[int | None] = mapped_column(nullable=True)
    answer_output_tokens: Mapped[int | None] = mapped_column(nullable=True)
    answer_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    answer_created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    conversation: Mapped[Conversation] = relationship(back_populates="search_queries")
    sources: Mapped[list[Source]] = relationship(
        back_populates="search_query",
        cascade="all, delete-orphan",
        order_by="Source.id",
    )


class Source(Base):
    __tablename__ = "sources"
    __table_args__ = (Index("ix_sources_search_query", "search_query_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    search_query_id: Mapped[int] = mapped_column(
        ForeignKey("search_queries.id", ondelete="CASCADE"), nullable=False
    )
    url: Mapped[str] = mapped_column(String(2048), nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    domain: Mapped[str] = mapped_column(String(255), nullable=False)
    snippet: Mapped[str] = mapped_column(Text, nullable=False, default="")
    engine: Mapped[str | None] = mapped_column(String(100), nullable=True)
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    search_query: Mapped[SearchQuery] = relationship(back_populates="sources")

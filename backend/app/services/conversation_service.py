from __future__ import annotations

from datetime import datetime, timezone
from typing import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.conversation import Conversation
from app.models.message import Message
from app.models.search import SearchQuery, Source
from app.schemas.conversations import (
    ConversationCreate,
    ConversationRead,
    ConversationSummary,
    ConversationUpdate,
    MessageCreate,
    MessageRead,
)
from app.schemas.search import SearchQueryRead, SourceRead


def _conversation_query():
    return select(Conversation).options(
        selectinload(Conversation.messages),
        selectinload(Conversation.search_queries).selectinload(SearchQuery.sources),
    )


def _summary(conversation: Conversation) -> ConversationSummary:
    return ConversationSummary(
        id=conversation.id,
        title=conversation.title,
        pinned=conversation.pinned,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        message_count=len(conversation.messages),
    )


def _read_source(source: Source) -> SourceRead:
    return SourceRead(
        id=source.id,
        url=source.url,
        title=source.title,
        domain=source.domain,
        snippet=source.snippet,
        engine=source.engine,
        score=source.score,
        retrieved_at=source.retrieved_at,
    )


def _read_search(search: SearchQuery) -> SearchQueryRead:
    return SearchQueryRead(
        id=search.id,
        query=search.query,
        provider=search.provider,
        created_at=search.created_at,
        sources=[_read_source(source) for source in search.sources],
    )


def list_conversations(db: Session) -> Sequence[ConversationSummary]:
    conversations = db.scalars(
        _conversation_query().order_by(Conversation.pinned.desc(), Conversation.updated_at.desc())
    ).all()
    return [_summary(conversation) for conversation in conversations]


def create_conversation(db: Session, payload: ConversationCreate) -> ConversationRead:
    conversation = Conversation(title=payload.title or "New research")
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return ConversationRead(
        id=conversation.id,
        title=conversation.title,
        pinned=conversation.pinned,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        message_count=0,
        messages=[],
        searches=[],
    )


def get_conversation(db: Session, conversation_id: str) -> Conversation | None:
    return db.scalar(_conversation_query().where(Conversation.id == conversation_id))


def read_conversation(conversation: Conversation) -> ConversationRead:
    return ConversationRead(
        id=conversation.id,
        title=conversation.title,
        pinned=conversation.pinned,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        message_count=len(conversation.messages),
        messages=[
            MessageRead(
                id=message.id,
                role=message.role,
                content=message.content,
                created_at=message.created_at,
            )
            for message in conversation.messages
        ],
        searches=[_read_search(search) for search in conversation.search_queries],
    )


def update_conversation(
    db: Session, conversation: Conversation, changes: ConversationUpdate
) -> ConversationRead:
    values = changes.model_dump(exclude_unset=True, exclude_none=True)
    if "title" in values:
        conversation.title = values["title"]
    if "pinned" in values:
        conversation.pinned = values["pinned"]
    conversation.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(conversation)
    return read_conversation(conversation)


def delete_conversation(db: Session, conversation: Conversation) -> None:
    db.delete(conversation)
    db.commit()


def add_message(
    db: Session, conversation: Conversation, payload: MessageCreate
) -> Message:
    message = Message(
        conversation_id=conversation.id,
        role=payload.role,
        content=payload.content,
    )
    conversation.messages.append(message)
    conversation.updated_at = datetime.now(timezone.utc)
    db.add(message)
    db.commit()
    db.refresh(message)
    return message

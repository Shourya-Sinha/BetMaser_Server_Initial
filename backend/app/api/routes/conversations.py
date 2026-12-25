from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.schemas.conversations import (
    ConversationCreate,
    ConversationRead,
    ConversationSummary,
    ConversationUpdate,
    MessageCreate,
    MessageRead,
)
from app.services import conversation_service


router = APIRouter(prefix="/conversations", tags=["conversations"])


def _get_or_404(db: Session, conversation_id: str):
    conversation = conversation_service.get_conversation(db, conversation_id)
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    return conversation


@router.get("", response_model=list[ConversationSummary])
def list_conversations(db: Session = Depends(get_db)) -> list[ConversationSummary]:
    return list(conversation_service.list_conversations(db))


@router.post("", response_model=ConversationRead, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate, db: Session = Depends(get_db)
) -> ConversationRead:
    return conversation_service.create_conversation(db, payload)


@router.get("/{conversation_id}", response_model=ConversationRead)
def read_conversation(
    conversation_id: str, db: Session = Depends(get_db)
) -> ConversationRead:
    return conversation_service.read_conversation(_get_or_404(db, conversation_id))


@router.patch("/{conversation_id}", response_model=ConversationRead)
def update_conversation(
    conversation_id: str,
    payload: ConversationUpdate,
    db: Session = Depends(get_db),
) -> ConversationRead:
    conversation = _get_or_404(db, conversation_id)
    return conversation_service.update_conversation(db, conversation, payload)


@router.delete(
    "/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
)
def delete_conversation(
    conversation_id: str, db: Session = Depends(get_db)
) -> Response:
    conversation = _get_or_404(db, conversation_id)
    conversation_service.delete_conversation(db, conversation)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{conversation_id}/messages",
    response_model=MessageRead,
    status_code=status.HTTP_201_CREATED,
)
def add_message(
    conversation_id: str,
    payload: MessageCreate,
    db: Session = Depends(get_db),
) -> MessageRead:
    conversation = _get_or_404(db, conversation_id)
    message = conversation_service.add_message(db, conversation, payload)
    return MessageRead(
        id=message.id,
        role=message.role,
        content=message.content,
        created_at=message.created_at,
    )

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.search import Source
from app.schemas.search import SourceContentRead
from app.services.source_reader import SourceReader, SourceReadError


router = APIRouter(prefix="/sources", tags=["sources"])


def get_source_reader() -> SourceReader:
    return SourceReader()


@router.get("/{source_id}/content", response_model=SourceContentRead)
def read_source_content(
    source_id: int,
    db: Session = Depends(get_db),
    reader: SourceReader = Depends(get_source_reader),
) -> SourceContentRead:
    source = db.get(Source, source_id)
    if source is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
    try:
        return reader.read(source)
    except SourceReadError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

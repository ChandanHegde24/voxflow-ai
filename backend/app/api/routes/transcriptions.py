"""Owner-scoped transcription history REST endpoints."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user_id
from app.db.session import get_db
from app.models import Transcription
from app.schemas.transcriptions import (
    TranscriptionCreate,
    TranscriptionPage,
    TranscriptionRead,
    TranscriptionUpdate,
)
from app.services import transcriptions as service

router = APIRouter(prefix="/transcriptions", tags=["transcriptions"])
CurrentUser = Annotated[UUID, Depends(get_current_user_id)]
Database = Annotated[Session, Depends(get_db)]


@router.post(
    "",
    response_model=TranscriptionRead,
    status_code=status.HTTP_201_CREATED,
    summary="Save a completed transcription",
)
def create_transcription(
    values: TranscriptionCreate, owner_id: CurrentUser, session: Database
) -> Transcription:
    """Persist a finalized transcript for the authenticated user."""
    return service.create_transcription(session, owner_id, values)


@router.get("", response_model=TranscriptionPage, summary="List transcription history")
def list_transcriptions(
    owner_id: CurrentUser,
    session: Database,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    search: str | None = Query(default=None, min_length=1, max_length=200),
    language: str | None = Query(default=None, min_length=2, max_length=16),
    sort: Literal["asc", "desc"] = Query(default="desc"),
) -> TranscriptionPage:
    """Return newest-first owner history with optional search and language filter."""
    items, total = service.list_transcriptions(
        session,
        owner_id,
        limit=limit,
        offset=offset,
        search=search,
        language=language,
        sort=sort,
    )
    return TranscriptionPage(items=items, total=total, limit=limit, offset=offset)


@router.get("/{transcription_id}", response_model=TranscriptionRead)
def get_transcription(
    transcription_id: UUID, owner_id: CurrentUser, session: Database
) -> Transcription:
    """Fetch a record only when it belongs to the authenticated user."""
    transcription = service.get_transcription(session, owner_id, transcription_id)
    if transcription is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcription not found.")
    return transcription


@router.put("/{transcription_id}", response_model=TranscriptionRead)
def update_transcription(
    transcription_id: UUID,
    values: TranscriptionUpdate,
    owner_id: CurrentUser,
    session: Database,
) -> Transcription:
    """Edit the title and/or user-visible transcript without replacing source text."""
    transcription = service.update_transcription(session, owner_id, transcription_id, values)
    if transcription is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcription not found.")
    return transcription


@router.delete("/{transcription_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transcription(
    transcription_id: UUID, owner_id: CurrentUser, session: Database
) -> Response:
    """Delete an owned transcription, hiding records owned by other users."""
    if not service.delete_transcription(session, owner_id, transcription_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcription not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)

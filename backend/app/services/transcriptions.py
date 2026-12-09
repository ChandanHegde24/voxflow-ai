"""User-scoped transcription persistence operations."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import transaction_scope
from app.models import Transcription
from app.schemas.transcriptions import TranscriptionCreate, TranscriptionUpdate


def create_transcription(
    session: Session, owner_id: UUID, values: TranscriptionCreate
) -> Transcription:
    """Create a transcription for the authenticated owner in one transaction."""
    with transaction_scope(session):
        transcription = Transcription(user_id=owner_id, **values.model_dump())
        session.add(transcription)
        session.flush()
    return transcription


def get_transcription(session: Session, owner_id: UUID, transcription_id: UUID) -> Transcription | None:
    """Fetch a transcription only when it belongs to ``owner_id``."""
    statement = select(Transcription).where(
        Transcription.id == transcription_id,
        Transcription.user_id == owner_id,
    )
    return session.scalar(statement)


def list_transcriptions(
    session: Session, owner_id: UUID, *, limit: int = 20, offset: int = 0
) -> list[Transcription]:
    """Return a bounded page of the owner's newest transcriptions."""
    statement = (
        select(Transcription)
        .where(Transcription.user_id == owner_id)
        .order_by(Transcription.created_at.desc(), Transcription.id.desc())
        .limit(max(1, min(limit, 100)))
        .offset(max(offset, 0))
    )
    return list(session.scalars(statement))


def update_transcription(
    session: Session,
    owner_id: UUID,
    transcription_id: UUID,
    values: TranscriptionUpdate,
) -> Transcription | None:
    """Update permitted fields, scoped to the owner, in one transaction."""
    with transaction_scope(session):
        transcription = session.scalar(
            select(Transcription).where(
                Transcription.id == transcription_id,
                Transcription.user_id == owner_id,
            )
        )
        if transcription is None:
            return None
        for field, value in values.model_dump(exclude_unset=True).items():
            setattr(transcription, field, value)
        session.flush()
    return transcription


def delete_transcription(session: Session, owner_id: UUID, transcription_id: UUID) -> bool:
    """Delete an owned record; return false for missing or foreign records."""
    with transaction_scope(session):
        transcription = session.scalar(
            select(Transcription).where(
                Transcription.id == transcription_id,
                Transcription.user_id == owner_id,
            )
        )
        if transcription is None:
            return False
        session.delete(transcription)
        session.flush()
    return True

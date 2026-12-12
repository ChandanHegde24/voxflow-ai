"""User-scoped transcription persistence operations."""

from uuid import UUID

from sqlalchemy import func, or_, select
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


def get_transcription(
    session: Session, owner_id: UUID, transcription_id: UUID
) -> Transcription | None:
    """Fetch a transcription only when it belongs to ``owner_id``."""
    statement = select(Transcription).where(
        Transcription.id == transcription_id,
        Transcription.user_id == owner_id,
    )
    return session.scalar(statement)


def list_transcriptions(
    session: Session,
    owner_id: UUID,
    *,
    limit: int = 20,
    offset: int = 0,
    search: str | None = None,
    language: str | None = None,
    sort: str = "desc",
) -> tuple[list[Transcription], int]:
    """Return one owner-scoped history page and its filtered total count."""
    filters = [Transcription.user_id == owner_id]
    if search:
        filters.append(
            or_(
                Transcription.title.icontains(search, autoescape=True),
                Transcription.original_text.icontains(search, autoescape=True),
                Transcription.edited_text.icontains(search, autoescape=True),
            )
        )
    if language:
        filters.append(Transcription.language == language)
    count = session.scalar(select(func.count()).select_from(Transcription).where(*filters)) or 0
    order = Transcription.created_at.asc() if sort == "asc" else Transcription.created_at.desc()
    statement = (
        select(Transcription)
        .where(*filters)
        .order_by(order, Transcription.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(session.scalars(statement)), count


def get_dashboard_stats(session: Session, owner_id: UUID) -> dict[str, object]:
    """Return exact owner-scoped aggregates and recent records."""
    total = (
        session.scalar(
            select(func.count()).select_from(Transcription).where(Transcription.user_id == owner_id)
        )
        or 0
    )
    duration = (
        session.scalar(
            select(func.coalesce(func.sum(Transcription.duration), 0)).where(
                Transcription.user_id == owner_id
            )
        )
        or 0
    )
    language_rows = session.execute(
        select(
            Transcription.language,
            func.count().label("record_count"),
            func.coalesce(func.sum(Transcription.duration), 0).label("duration_seconds"),
        )
        .where(Transcription.user_id == owner_id)
        .group_by(Transcription.language)
        .order_by(func.count().desc(), Transcription.language.asc())
    ).all()
    recent, _ = list_transcriptions(session, owner_id, limit=5, offset=0)
    return {
        "total_transcriptions": total,
        "total_duration_seconds": float(duration),
        "languages": [
            {
                "language": language or "und",
                "count": count,
                "duration_seconds": float(language_duration),
            }
            for language, count, language_duration in language_rows
        ],
        "recent_transcriptions": recent,
    }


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

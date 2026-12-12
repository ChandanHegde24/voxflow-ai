"""Transcription persistence model."""

from __future__ import annotations

from decimal import Decimal
from typing import TYPE_CHECKING, Literal
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, ForeignKey, Index, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

TranscriptionStatus = Literal["recording", "processing", "completed", "failed", "interrupted"]

if TYPE_CHECKING:
    from app.models.user import User


class Transcription(TimestampMixin, Base):
    """A user's transcription and its source and edited text."""

    __tablename__ = "transcriptions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('recording', 'processing', 'completed', 'failed', 'interrupted')",
            name="status",
        ),
        CheckConstraint("duration IS NULL OR duration >= 0", name="duration_nonnegative"),
        Index("ix_transcriptions_user_created", "user_id", "created_at"),
        Index("ix_transcriptions_user_status", "user_id", "status"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE", name="fk_transcriptions_user_id_users"),
        nullable=False,
    )
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    original_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    edited_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    language: Mapped[str | None] = mapped_column(String(16), nullable=True)
    duration: Mapped[Decimal | None] = mapped_column(Numeric(12, 3), nullable=True)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="completed", server_default="completed"
    )
    user: Mapped[User] = relationship(back_populates="transcriptions")

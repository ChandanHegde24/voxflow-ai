"""Transcription request and response schemas."""

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

TranscriptionStatus = Literal["recording", "processing", "completed", "failed", "interrupted"]


class TranscriptionCreate(BaseModel):
    """Values accepted when creating a transcription owned by the caller."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=200)
    original_text: str = Field(min_length=1)
    edited_text: str | None = None
    language: str = Field(min_length=2, max_length=16)
    duration: Decimal = Field(ge=0, max_digits=12, decimal_places=3)
    status: Literal["completed"] = "completed"


class TranscriptionUpdate(BaseModel):
    """Patchable user-facing transcription fields."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=200)
    edited_text: str | None = None

    @model_validator(mode="after")
    def require_a_change(self) -> "TranscriptionUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class TranscriptionRead(BaseModel):
    """Persisted transcription representation."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    title: str | None
    original_text: str
    edited_text: str | None
    language: str | None
    duration: Decimal | None
    status: TranscriptionStatus
    created_at: datetime
    updated_at: datetime


class LanguageDistribution(BaseModel):
    """Per-language saved transcription totals for the dashboard."""

    language: str
    count: int
    duration_seconds: float


class TranscriptionDashboardStats(BaseModel):
    """Owner-scoped aggregates and the five latest saved transcripts."""

    total_transcriptions: int
    total_duration_seconds: float
    languages: list[LanguageDistribution]
    recent_transcriptions: list[TranscriptionRead]


class TranscriptionPage(BaseModel):
    """A page of history results with the total matching count."""

    items: list[TranscriptionRead]
    total: int
    limit: int
    offset: int

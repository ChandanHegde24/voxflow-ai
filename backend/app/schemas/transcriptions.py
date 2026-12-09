"""Transcription request and response schemas."""

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

TranscriptionStatus = Literal["recording", "processing", "completed", "failed", "interrupted"]


class TranscriptionCreate(BaseModel):
    """Values accepted when creating a transcription owned by the caller."""

    title: str | None = Field(default=None, max_length=200)
    original_text: str = ""
    language: str | None = Field(default=None, max_length=16)
    duration: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=3)
    status: TranscriptionStatus = "completed"


class TranscriptionUpdate(BaseModel):
    """Patchable user-facing transcription fields."""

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

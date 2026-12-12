"""Typed results returned by ASR engines and upload endpoints."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ASRSegment(BaseModel):
    """One finalized speech segment with offsets in seconds."""

    start: float = Field(ge=0)
    end: float = Field(ge=0)
    text: str


class ASRResult(BaseModel):
    """Complete result of one uploaded audio transcription."""

    text: str
    language: str | None
    language_probability: float | None = Field(default=None, ge=0, le=1)
    duration: float = Field(ge=0)
    segments: list[ASRSegment]
    processing_time_seconds: float = Field(ge=0)


class AudioTranscriptionResponse(ASRResult):
    """ASR result plus the persisted history record identifier."""

    model_config = ConfigDict(from_attributes=True)

    transcription_id: UUID | None

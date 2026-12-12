"""Owner-scoped transcription history REST endpoints."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user_id
from app.core.config import get_settings
from app.db.session import get_db
from app.models import Transcription
from app.schemas.asr import AudioTranscriptionResponse
from app.schemas.transcriptions import (
    TranscriptionCreate,
    TranscriptionDashboardStats,
    TranscriptionPage,
    TranscriptionRead,
    TranscriptionUpdate,
)
from app.services import transcriptions as service
from app.services.asr.errors import (
    ASRError,
    AudioTooLongError,
    EmptyAudioError,
    InferenceTimeoutError,
    InvalidLanguageHintError,
    ModelInitializationError,
    UnsupportedAudioError,
)

router = APIRouter(prefix="/transcriptions", tags=["transcriptions"])
CurrentUser = Annotated[UUID, Depends(get_current_user_id)]
Database = Annotated[Session, Depends(get_db)]


@router.post("/audio", response_model=AudioTranscriptionResponse, status_code=200)
async def transcribe_audio(
    request: Request,
    owner_id: CurrentUser,
    session: Database,
    audio: UploadFile = File(...),
    title: str | None = Form(default=None, max_length=200),
    language_hint: str | None = Form(default=None, max_length=16),
) -> AudioTranscriptionResponse:
    """Transcribe bounded uploaded audio and persist non-empty finalized speech."""
    settings = get_settings()
    try:
        content = await audio.read(settings.audio_max_file_bytes + 1)
    finally:
        await audio.close()
    if len(content) > settings.audio_max_file_bytes:
        raise HTTPException(status_code=413, detail="Audio file exceeds the configured size limit.")

    engine = getattr(request.app.state, "asr_engine", None)
    if engine is None:
        raise HTTPException(status_code=503, detail="Speech recognition is not available.")
    try:
        result = await engine.transcribe(content, language_hint=language_hint)
    except AudioTooLongError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except (EmptyAudioError, InvalidLanguageHintError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except UnsupportedAudioError as exc:
        raise HTTPException(status_code=415, detail=str(exc)) from exc
    except ModelInitializationError as exc:
        raise HTTPException(status_code=503, detail="Speech recognition is not available.") from exc
    except InferenceTimeoutError as exc:
        raise HTTPException(status_code=504, detail="Speech recognition timed out.") from exc
    except ASRError as exc:
        raise HTTPException(status_code=422, detail="Audio could not be transcribed.") from exc

    record_id = None
    if result.text.strip():
        record = service.create_transcription(
            session,
            owner_id,
            TranscriptionCreate(
                title=title,
                original_text=result.text,
                language=result.language or "und",
                duration=round(result.duration, 3),
            ),
        )
        record_id = record.id
    return AudioTranscriptionResponse(**result.model_dump(), transcription_id=record_id)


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


@router.get(
    "/dashboard", response_model=TranscriptionDashboardStats, summary="Get dashboard totals"
)
def get_dashboard_stats(owner_id: CurrentUser, session: Database) -> TranscriptionDashboardStats:
    """Return exact saved totals and recent records for the current owner."""
    return TranscriptionDashboardStats(**service.get_dashboard_stats(session, owner_id))


@router.get("/{transcription_id}", response_model=TranscriptionRead)
def get_transcription(
    transcription_id: UUID, owner_id: CurrentUser, session: Database
) -> Transcription:
    """Fetch a record only when it belongs to the authenticated user."""
    transcription = service.get_transcription(session, owner_id, transcription_id)
    if transcription is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Transcription not found."
        )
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
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Transcription not found."
        )
    return transcription


@router.delete("/{transcription_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transcription(
    transcription_id: UUID, owner_id: CurrentUser, session: Database
) -> Response:
    """Delete an owned transcription, hiding records owned by other users."""
    if not service.delete_transcription(session, owner_id, transcription_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Transcription not found."
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)

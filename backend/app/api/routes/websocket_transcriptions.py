"""Buffered WebSocket transcription protocol for browser microphone streams."""

from __future__ import annotations

import base64
import binascii
import json
import logging
import time
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.api.dependencies import get_websocket_user_id
from app.core.config import get_settings
from app.db.session import get_db
from app.schemas.transcriptions import TranscriptionCreate
from app.services import transcriptions as transcription_service
from app.services.asr.errors import ASRError, InferenceTimeoutError

logger = logging.getLogger(__name__)
router = APIRouter()

SUPPORTED_CODECS = {
    "audio/webm",
    "audio/webm;codecs=opus",
    "audio/ogg",
    "audio/ogg;codecs=opus",
    "audio/mp4",
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
}
WINDOW_SECONDS = 8.0
UPDATE_INTERVAL_SECONDS = 2.0
SILENCE_BOUNDARY_SECONDS = 0.8


@router.websocket("/ws/transcribe")
async def transcribe_socket(
    websocket: WebSocket,
    owner_id: UUID = Depends(get_websocket_user_id),
    session: Session = Depends(get_db),
) -> None:
    """Receive codec-preserving chunks, emit rolling hypotheses and persist on stop."""
    settings = get_settings()
    await websocket.accept()
    session_id = str(uuid4())
    engine = getattr(websocket.app.state, "asr_engine", None)
    if engine is None:
        await _error(websocket, "asr_unavailable", "Speech recognition is not available.")
        await websocket.close(code=1011)
        return

    encoded = bytearray()
    transcript_parts: list[str] = []
    language: str | None = None
    title: str | None = None
    language_hint: str | None = None
    recording = False
    paused = False
    last_inference = 0.0
    last_partial = ""
    finalized_until = 0.0
    segment_number = 0
    recording_duration = 0.0

    async def emit_result(*, flush: bool) -> float:
        nonlocal language, last_partial, finalized_until, segment_number
        if not encoded:
            return 0.0
        # During capture, infer on an overlapping tail window. A pause/stop is
        # the final decode boundary: infer the whole current part for stronger
        # language detection and to give Whisper full context for its final pass.
        window_transcriber = getattr(engine, "transcribe_window", None)
        if flush:
            result = await engine.transcribe(bytes(encoded), language_hint=language_hint)
        elif window_transcriber is not None:
            result = await window_transcriber(
                bytes(encoded), window_seconds=WINDOW_SECONDS, language_hint=language_hint
            )
        else:
            result = await engine.transcribe(bytes(encoded), language_hint=language_hint)
        language = result.language or language
        now_duration = result.duration
        time_offset = recording_duration
        # The rolling Whisper window overlaps by design. Segments older than the
        # silence/stability horizon are promoted once; the cursor blocks repeats.
        stable_before = now_duration if flush else max(0.0, now_duration - SILENCE_BOUNDARY_SECONDS)
        newly_final: list[str] = []
        for segment in result.segments:
            if segment.start < finalized_until or segment.end > stable_before:
                continue
            text = segment.text.strip()
            if text:
                segment_number += 1
                segment_id = f"{session_id}-{segment_number}"
                transcript_parts.append(text)
                newly_final.append(text)
                await websocket.send_json(
                    {
                        "type": "final_segment",
                        "session_id": session_id,
                        "segment_id": segment_id,
                        "text": text,
                        "language": language,
                        "timestamp": {
                            "start": time_offset + segment.start,
                            "end": time_offset + segment.end,
                        },
                        "final": True,
                    }
                )
            finalized_until = max(finalized_until, segment.end)

        pending = " ".join(
            segment.text.strip()
            for segment in result.segments
            if segment.text.strip() and segment.end > finalized_until
        ).strip()
        if pending and pending != last_partial and not flush:
            await websocket.send_json(
                {
                    "type": "partial_transcript",
                    "session_id": session_id,
                    "segment_id": f"{session_id}-partial",
                    "text": pending,
                    "language": language,
                    "timestamp": {
                        "start": time_offset + finalized_until,
                        "end": time_offset + now_duration,
                    },
                    "final": False,
                }
            )
            last_partial = pending
        if flush:
            # If VAD yielded no timestamps or text remained beyond the stable
            # horizon, flush the final hypothesis once at a user boundary.
            remainder = pending or (
                result.text.strip() if not newly_final and not transcript_parts else ""
            )
            if remainder:
                segment_number += 1
                transcript_parts.append(remainder)
                await websocket.send_json(
                    {
                        "type": "final_segment",
                        "session_id": session_id,
                        "segment_id": f"{session_id}-{segment_number}",
                        "text": remainder,
                        "language": language,
                        "timestamp": {
                            "start": time_offset + finalized_until,
                            "end": time_offset + now_duration,
                        },
                        "final": True,
                    }
                )
            last_partial = ""
            finalized_until = now_duration
            return now_duration
        return 0.0

    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break
            raw = message.get("bytes")
            control = message.get("text")
            if raw is not None:
                if not recording or paused:
                    await _error(
                        websocket,
                        "invalid_state",
                        "Send start or resume before audio chunks.",
                        session_id,
                    )
                    continue
                chunk = raw
            elif control is not None:
                if len(control.encode("utf-8")) > 128 * 1024:
                    await _error(
                        websocket,
                        "message_too_large",
                        "Control message exceeds the size limit.",
                        session_id,
                    )
                    await websocket.close(code=1009)
                    return
                try:
                    payload = json.loads(control)
                    if not isinstance(payload, dict):
                        raise ValueError("Control message must be a JSON object.")
                    kind = payload.get("type")
                    if kind == "start":
                        if recording:
                            raise ValueError("A session has already started.")
                        # Keep recognized codec parameters intact when supplied.
                        raw_codec = str(payload.get("codec", "")).lower()
                        if raw_codec not in SUPPORTED_CODECS:
                            raise ValueError(
                                "Unsupported audio codec. Use WebM/Opus, Ogg/Opus, MP4, "
                                "MP3, or WAV."
                            )
                        language_hint = payload.get("language_hint")
                        if language_hint is not None and (
                            not isinstance(language_hint, str) or len(language_hint) > 16
                        ):
                            raise ValueError("language_hint must be a short language code or auto.")
                        title = payload.get("title")
                        if title is not None and (not isinstance(title, str) or len(title) > 200):
                            raise ValueError("title must contain at most 200 characters.")
                        recording = True
                        last_inference = time.monotonic()
                        await websocket.send_json(
                            {
                                "type": "session_started",
                                "session_id": session_id,
                                "timestamp": time.time(),
                            }
                        )
                        continue
                    if kind == "audio_chunk":
                        data = payload.get("data")
                        if not isinstance(data, str):
                            raise ValueError("audio_chunk.data must be base64 encoded.")
                        try:
                            chunk = base64.b64decode(data, validate=True)
                        except (binascii.Error, ValueError) as exc:
                            raise ValueError("audio_chunk.data is not valid base64.") from exc
                    elif kind in {"stop", "cancel", "pause", "resume"}:
                        if kind == "cancel":
                            encoded.clear()
                            transcript_parts.clear()
                            await websocket.send_json(
                                {
                                    "type": "session_completed",
                                    "session_id": session_id,
                                    "cancelled": True,
                                }
                            )
                            return
                        if not recording:
                            raise ValueError("Send start before session control messages.")
                        if kind == "pause" and recording and not paused:
                            recording_duration += await emit_result(flush=True)
                            encoded.clear()
                            paused = True
                            continue
                        if kind == "resume" and recording and paused:
                            paused = False
                            finalized_until = 0.0
                            last_partial = ""
                            last_inference = time.monotonic()
                            continue
                        if kind == "stop":
                            recording_duration += await emit_result(flush=True)
                            text = " ".join(
                                part.strip() for part in transcript_parts if part.strip()
                            ).strip()
                            duration = recording_duration
                            record_id = None
                            if text:
                                record = transcription_service.create_transcription(
                                    session,
                                    owner_id,
                                    TranscriptionCreate(
                                        title=title,
                                        original_text=text,
                                        language=language or "und",
                                        duration=round(duration, 3),
                                    ),
                                )
                                session.commit()
                                record_id = str(record.id)
                            await websocket.send_json(
                                {
                                    "type": "session_completed",
                                    "session_id": session_id,
                                    "transcription_id": record_id,
                                    "text": text,
                                    "language": language,
                                    "duration": round(duration, 3),
                                    "timestamp": time.time(),
                                    "final": True,
                                }
                            )
                            return
                        continue
                    else:
                        await _error(
                            websocket,
                            "invalid_message",
                            "Unknown WebSocket message type.",
                            session_id,
                        )
                        continue
                    if not recording or paused:
                        await _error(
                            websocket,
                            "invalid_state",
                            "Send start before audio chunks.",
                            session_id,
                        )
                        continue
                except (ValueError, ValidationError, TypeError) as exc:
                    await _error(websocket, "invalid_message", str(exc), session_id)
                    continue
            else:
                await _error(
                    websocket,
                    "invalid_message",
                    "Expected a JSON control message or binary audio frame.",
                    session_id,
                )
                continue

            if len(chunk) == 0:
                await _error(
                    websocket, "empty_chunk", "Audio chunks must not be empty.", session_id
                )
                continue
            if (
                len(chunk) > 1024 * 1024
                or len(encoded) + len(chunk) > settings.audio_max_file_bytes
            ):
                await _error(
                    websocket,
                    "audio_too_large",
                    "Audio stream exceeds the configured size limit.",
                    session_id,
                )
                await websocket.close(code=1009)
                return
            encoded.extend(chunk)
            now = time.monotonic()
            # Avoid an inference for every tiny MediaRecorder event. Whisper is
            # called on a growing container, then crops an 8s window with overlap.
            if now - last_inference >= UPDATE_INTERVAL_SECONDS and len(encoded) >= 16_000:
                try:
                    await emit_result(flush=False)
                    last_inference = now
                except InferenceTimeoutError:
                    await _error(
                        websocket,
                        "inference_timeout",
                        "Transcription took too long. Please try a shorter recording.",
                        session_id,
                    )
                    encoded.clear()
                    paused = True
                except ASRError as exc:
                    await _error(websocket, "audio_decode_failed", str(exc), session_id)
                    encoded.clear()
                    paused = True
    except WebSocketDisconnect:
        logger.info("Transcription WebSocket disconnected", extra={"session_id": session_id})
    except InferenceTimeoutError:
        logger.warning("Transcription inference timed out", extra={"session_id": session_id})
        try:
            await _error(
                websocket,
                "inference_timeout",
                "Transcription took too long. Please try a shorter recording.",
                session_id,
            )
        except Exception:
            pass
    except Exception:
        logger.exception("Transcription WebSocket failed", extra={"session_id": session_id})
        try:
            await _error(
                websocket,
                "internal_error",
                "The transcription session ended unexpectedly.",
                session_id,
            )
        except Exception:
            pass
    finally:
        encoded.clear()
        transcript_parts.clear()
        try:
            await websocket.close()
        except Exception:
            pass


async def _error(
    websocket: WebSocket, code: str, message: str, session_id: str | None = None
) -> None:
    """Send a protocol-safe error without exposing internal paths or traces."""
    await websocket.send_json(
        {
            "type": "error",
            "code": code,
            "message": message,
            "session_id": session_id,
            "timestamp": time.time(),
        }
    )

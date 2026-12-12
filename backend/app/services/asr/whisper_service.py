"""Faster-Whisper engine with bounded, asynchronous access to one loaded model."""

from __future__ import annotations

import asyncio
import io
import logging
import re
import time
from typing import TYPE_CHECKING, Any

from app.schemas.asr import ASRResult, ASRSegment
from app.services.asr.base import ASREngine
from app.services.asr.errors import (
    ASRError,
    AudioTooLongError,
    EmptyAudioError,
    InferenceTimeoutError,
    InvalidLanguageHintError,
    ModelInitializationError,
    UnsupportedAudioError,
)

if TYPE_CHECKING:
    from faster_whisper import WhisperModel

logger = logging.getLogger(__name__)


class WhisperService(ASREngine):
    """Load Faster-Whisper once and serialize/cap inference with an async semaphore."""

    def __init__(
        self,
        *,
        model_size: str = "base",
        device: str = "cpu",
        compute_type: str = "int8",
        concurrency: int = 1,
        max_duration_seconds: int = 600,
        vad_filter: bool = True,
        model_init_timeout_seconds: int = 840,
        inference_timeout_seconds: int = 300,
    ) -> None:
        self.model_size = model_size
        self.device = device
        self.compute_type = compute_type
        self.max_duration_seconds = max_duration_seconds
        self.vad_filter = vad_filter
        self.model_init_timeout_seconds = model_init_timeout_seconds
        self.inference_timeout_seconds = inference_timeout_seconds
        self._model: WhisperModel | None = None
        self._semaphore = asyncio.Semaphore(concurrency)
        self._inference_tasks: set[asyncio.Task[ASRResult]] = set()

    async def initialize(self) -> None:
        """Load weights off the event loop and fail startup with a safe diagnostic."""
        if self._model is not None:
            return
        try:
            await asyncio.wait_for(
                asyncio.to_thread(self._load_model), timeout=self.model_init_timeout_seconds
            )
        except TimeoutError as exc:
            logger.error(
                "Faster-Whisper initialization timed out (model=%s, timeout_seconds=%s)",
                self.model_size,
                self.model_init_timeout_seconds,
            )
            raise ModelInitializationError(
                f"Model initialization exceeded {self.model_init_timeout_seconds} seconds."
            ) from exc
        except Exception as exc:
            logger.exception(
                "Faster-Whisper initialization failed (model=%s, device=%s)",
                self.model_size,
                self.device,
            )
            raise ModelInitializationError(
                f"Could not initialize the configured ASR model ({self.model_size}, {self.device})."
            ) from exc

    def _load_model(self) -> None:
        from faster_whisper import WhisperModel

        self._model = WhisperModel(
            self.model_size,
            device=self.device,
            compute_type=self.compute_type,
        )

    async def transcribe(self, audio: bytes, language_hint: str | None = None) -> ASRResult:
        """Run decode and inference in a worker thread, bounded by configured capacity."""
        hint = _normalize_language_hint(language_hint)
        return await self._run_inference(audio, hint)

    async def transcribe_window(
        self, audio: bytes, *, window_seconds: float, language_hint: str | None = None
    ) -> ASRResult:
        """Decode the growing container and infer on its overlapping tail window."""
        hint = _normalize_language_hint(language_hint)
        return await self._run_inference(audio, hint, max(1.0, window_seconds))

    async def _run_inference(
        self, audio: bytes, language_hint: str | None, window_seconds: float | None = None
    ) -> ASRResult:
        """Bound inference and retain its slot until timed-out thread work ends."""
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.inference_timeout_seconds
        try:
            await asyncio.wait_for(
                self._semaphore.acquire(), timeout=self.inference_timeout_seconds
            )
        except TimeoutError as exc:
            raise InferenceTimeoutError("ASR capacity wait exceeded its deadline.") from exc

        slot_transferred = False

        def release_after_worker_finishes(finished: asyncio.Task[ASRResult]) -> None:
            if not finished.cancelled():
                finished.exception()
            self._semaphore.release()

        def forget_finished_worker(finished: asyncio.Task[ASRResult]) -> None:
            self._inference_tasks.discard(finished)

        try:
            task = asyncio.create_task(
                asyncio.to_thread(self._transcribe_sync, audio, language_hint, window_seconds)
            )
            self._inference_tasks.add(task)
            task.add_done_callback(forget_finished_worker)
            try:
                remaining = deadline - loop.time()
                if remaining <= 0:
                    raise TimeoutError
                return await asyncio.wait_for(asyncio.shield(task), timeout=remaining)
            except TimeoutError as exc:
                slot_transferred = True
                task.add_done_callback(release_after_worker_finishes)
                logger.error(
                    "Faster-Whisper inference timed out (timeout_seconds=%s)",
                    self.inference_timeout_seconds,
                )
                raise InferenceTimeoutError(
                    f"Transcription exceeded {self.inference_timeout_seconds} seconds."
                ) from exc
            except asyncio.CancelledError:
                slot_transferred = True
                task.add_done_callback(release_after_worker_finishes)
                raise
        finally:
            if not slot_transferred:
                self._semaphore.release()

    def _transcribe_sync(
        self, audio: bytes, language_hint: str | None, window_seconds: float | None = None
    ) -> ASRResult:
        import av
        import numpy as np

        started = time.perf_counter()
        samples, duration = self._decode_audio(audio, av, np)
        if samples.size == 0:
            raise EmptyAudioError("The uploaded audio contains no samples.")
        if duration > self.max_duration_seconds:
            raise AudioTooLongError(
                f"Audio exceeds the {self.max_duration_seconds}-second duration limit."
            )

        offset = 0.0
        if window_seconds is not None and duration > window_seconds:
            offset = duration - window_seconds
            samples = samples[int(offset * 16000) :]

        # Near-zero PCM is handled directly so Whisper cannot hallucinate from silence.
        if float(np.sqrt(np.mean(np.square(samples, dtype=np.float64)))) < 1e-5:
            return ASRResult(
                text="",
                language=language_hint,
                language_probability=None,
                duration=duration,
                segments=[],
                processing_time_seconds=time.perf_counter() - started,
            )

        if self._model is None:
            raise ModelInitializationError("The ASR model is not initialized.")
        assert self._model is not None
        try:
            segment_stream, info = self._model.transcribe(
                samples,
                language=language_hint,
                beam_size=5,
                vad_filter=self.vad_filter,
            )
            segments = [
                ASRSegment(
                    start=offset + float(item.start),
                    end=offset + float(item.end),
                    text=item.text.strip(),
                )
                for item in segment_stream
                if item.text.strip()
            ]
        except Exception as exc:
            logger.exception("Faster-Whisper inference failed")
            raise UnsupportedAudioError("Audio could not be processed by the ASR engine.") from exc

        return ASRResult(
            text=" ".join(segment.text for segment in segments),
            language=getattr(info, "language", None),
            language_probability=getattr(info, "language_probability", None),
            duration=duration,
            segments=segments,
            processing_time_seconds=time.perf_counter() - started,
        )

    def _decode_audio(self, audio: bytes, av_module: Any, np_module: Any) -> tuple[Any, float]:
        """Decode bytes through PyAV to normalized 16 kHz mono float PCM."""
        if not audio:
            raise EmptyAudioError("The uploaded audio is empty.")
        av = av_module
        np = np_module
        try:
            container = av.open(io.BytesIO(audio))
            with container:
                if not container.streams.audio:
                    raise UnsupportedAudioError("The uploaded file has no audio stream.")
                stream = container.streams.audio[0]
                if container.duration is not None:
                    declared_duration = float(container.duration / av.time_base)
                    if declared_duration > self.max_duration_seconds:
                        raise AudioTooLongError(
                            f"Audio exceeds the {self.max_duration_seconds}-second duration limit."
                        )
                resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
                decoded: list[object] = []
                sample_count = 0
                max_samples = self.max_duration_seconds * 16000
                for frame in container.decode(stream):
                    for output_frame in resampler.resample(frame):
                        frame_samples = output_frame.to_ndarray().reshape(-1)
                        sample_count += int(frame_samples.size)
                        if sample_count > max_samples:
                            raise AudioTooLongError(
                                f"Audio exceeds the {self.max_duration_seconds}-second "
                                "duration limit."
                            )
                        decoded.append(frame_samples)
                for output_frame in resampler.resample(None):
                    frame_samples = output_frame.to_ndarray().reshape(-1)
                    sample_count += int(frame_samples.size)
                    if sample_count > max_samples:
                        raise AudioTooLongError(
                            f"Audio exceeds the {self.max_duration_seconds}-second duration limit."
                        )
                    decoded.append(frame_samples)
                if not decoded:
                    raise EmptyAudioError("The uploaded audio contains no samples.")
                pcm = np.concatenate(decoded).astype(np.float32) / 32768.0
                return pcm, float(pcm.size / 16000)
        except ASRError:
            raise
        except Exception as exc:
            raise UnsupportedAudioError("The uploaded file is unsupported or corrupted.") from exc

    async def close(self) -> None:
        """Release CTranslate2 resources and model memory on application shutdown."""
        pending = [task for task in self._inference_tasks if not task.done()]
        if pending:
            _, pending = await asyncio.wait(pending, timeout=30)
        if pending:
            logger.warning(
                "Leaving Whisper model loaded while inference threads are still draining",
                extra={"pending_inference_count": len(pending)},
            )
            return
        model, self._model = self._model, None
        if model is not None:
            await asyncio.to_thread(self._release_model, model)

    @staticmethod
    def _release_model(model: object) -> None:
        # Dropping the final CTranslate2 model reference releases its native resources.
        del model


def _normalize_language_hint(language_hint: str | None) -> str | None:
    """Map Hinglish to Whisper's auto-detection and validate standard short codes."""
    if language_hint is None or language_hint.strip().lower() in {"", "auto", "hinglish"}:
        return None
    language = language_hint.strip().lower()
    from faster_whisper.tokenizer import _LANGUAGE_CODES

    if not re.fullmatch(r"[a-z]{2,3}", language) or language not in _LANGUAGE_CODES:
        raise InvalidLanguageHintError("Use a supported Whisper language code or 'auto'.")
    return language

"""Unit tests for audio decoding, empty input, errors, and Whisper result mapping."""

import asyncio
import io
import wave
from types import SimpleNamespace

import pytest

np = pytest.importorskip(
    "numpy", reason="install the optional ASR dependencies to run decoder tests"
)
pytest.importorskip("av", reason="install the optional ASR dependencies to run decoder tests")

from app.services.asr.errors import (  # noqa: E402
    AudioTooLongError,
    EmptyAudioError,
    InferenceTimeoutError,
    ModelInitializationError,
    UnsupportedAudioError,
)
from app.services.asr.whisper_service import (  # noqa: E402
    WhisperService,
    _normalize_language_hint,
)


def make_wave(*, seconds: float = 1, silence: bool = False) -> bytes:
    """Generate short deterministic PCM for decode-path tests (not speech samples)."""
    rate = 16000
    count = int(rate * seconds)
    if silence:
        pcm = np.zeros(count, dtype=np.int16)
    else:
        t = np.arange(count) / rate
        pcm = (np.sin(2 * np.pi * 440 * t) * 12000).astype(np.int16)
    output = io.BytesIO()
    with wave.open(output, "wb") as stream:
        stream.setnchannels(1)
        stream.setsampwidth(2)
        stream.setframerate(rate)
        stream.writeframes(pcm.tobytes())
    return output.getvalue()


class FakeWhisperModel:
    """Minimal stand-in matching Faster-Whisper's model call for mapping tests."""

    def __init__(self) -> None:
        self.hint = None

    def transcribe(self, audio, **kwargs):  # type: ignore[no-untyped-def]
        self.hint = kwargs["language"]
        segment = SimpleNamespace(start=0.2, end=0.8, text=" Hello world.")
        info = SimpleNamespace(language="en", language_probability=0.97)
        return iter([segment]), info


def test_transcribe_decodes_audio_and_maps_segments_and_timing() -> None:
    service = WhisperService()
    fake_model = FakeWhisperModel()
    service._model = fake_model  # type: ignore[assignment]

    result = asyncio.run(service.transcribe(make_wave(), language_hint="en"))

    assert result.text == "Hello world."
    assert result.language == "en"
    assert result.duration == pytest.approx(1, abs=0.01)
    assert result.segments[0].start == 0.2
    assert result.segments[0].end == 0.8
    assert fake_model.hint == "en"
    assert result.processing_time_seconds >= 0


def test_silence_returns_empty_result_without_model_call() -> None:
    result = asyncio.run(WhisperService().transcribe(make_wave(silence=True), "hi"))

    assert result.text == ""
    assert result.language == "hi"
    assert result.segments == []
    assert result.duration == pytest.approx(1, abs=0.01)


def test_corrupt_empty_and_too_long_audio_are_rejected() -> None:
    service = WhisperService(max_duration_seconds=1)
    with pytest.raises(UnsupportedAudioError):
        service._decode_audio(b"not an audio container", __import__("av"), np)
    with pytest.raises(EmptyAudioError):
        asyncio.run(service.transcribe(b""))

    service._model = FakeWhisperModel()  # type: ignore[assignment]
    with pytest.raises(AudioTooLongError):
        asyncio.run(service.transcribe(make_wave(seconds=2)))


def test_missing_model_and_hinglish_hint_behavior() -> None:
    with pytest.raises(ModelInitializationError):
        asyncio.run(WhisperService().transcribe(make_wave()))
    assert _normalize_language_hint("hinglish") is None
    assert _normalize_language_hint("HI") == "hi"


def test_model_initialization_timeout_fails_startup(monkeypatch) -> None:
    """A stalled model download/load aborts startup within its configured budget."""
    import time

    service = WhisperService(model_init_timeout_seconds=0.01)

    def slow_initialization() -> None:
        time.sleep(0.05)

    monkeypatch.setattr(service, "_load_model", slow_initialization)
    with pytest.raises(ModelInitializationError, match="exceeded 0.01 seconds"):
        asyncio.run(service.initialize())


def test_inference_timeout_keeps_capacity_reserved_until_worker_finishes(monkeypatch) -> None:
    """A timed out thread must not let a second inference overcommit the model."""
    service = WhisperService(inference_timeout_seconds=0.01)

    def slow_transcription(*_args):
        import time

        time.sleep(0.05)
        raise RuntimeError("finished after timeout")

    monkeypatch.setattr(service, "_transcribe_sync", slow_transcription)

    async def exercise_timeout() -> None:
        with pytest.raises(InferenceTimeoutError):
            await service._run_inference(b"audio", None)
        assert service._semaphore.locked()
        await asyncio.sleep(0.08)
        assert not service._semaphore.locked()

    asyncio.run(exercise_timeout())

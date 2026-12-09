"""Avoid downloading/loading model weights in route integration tests."""

import pytest

from app.main import app
from app.schemas.asr import ASRResult, ASRSegment


class FakeASREngine:
    """Small deterministic engine used only by HTTP tests."""

    async def initialize(self) -> None:
        return None

    async def transcribe(self, audio: bytes, language_hint: str | None = None) -> ASRResult:
        return ASRResult(
            text="Test transcript",
            language=language_hint or "en",
            language_probability=0.99,
            duration=1.0,
            segments=[ASRSegment(start=0.0, end=1.0, text="Test transcript")],
            processing_time_seconds=0.01,
        )

    async def close(self) -> None:
        return None


@pytest.fixture(autouse=True)
def inject_fake_asr_engine():
    """Keep ordinary route tests independent of model downloads and GPU setup."""
    app.state.asr_service_factory = FakeASREngine
    yield
    if hasattr(app.state, "asr_service_factory"):
        del app.state.asr_service_factory

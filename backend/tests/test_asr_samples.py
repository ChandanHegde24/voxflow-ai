"""Opt-in real CPU model checks against explicitly licensed short audio samples."""

import asyncio
import os
from pathlib import Path

import pytest

from app.services.asr.whisper_service import WhisperService

SAMPLES = Path(__file__).parent / "assets"
ENABLED = os.getenv("RUN_ASR_SAMPLE_TESTS") == "1"


@pytest.fixture(scope="module")
def loaded_whisper():
    """Load the configured model once for the opt-in speech checks."""
    service = WhisperService(
        model_size=os.getenv("MODEL_SIZE", "base"),
        device=os.getenv("DEVICE", "cpu"),
        compute_type=os.getenv("COMPUTE_TYPE", "int8"),
    )
    asyncio.run(service.initialize())
    yield service
    asyncio.run(service.close())


@pytest.mark.asr_slow
@pytest.mark.skipif(not ENABLED, reason="set RUN_ASR_SAMPLE_TESTS=1 to download/load model weights")
@pytest.mark.parametrize(
    ("filename", "language_hint", "expected_language"),
    [
        ("english-synthetic.mp3", None, "en"),
        ("hindi-cc0-hinglish-reading.mp3", None, "hi"),
        ("hindi-cc0-hinglish-reading.mp3", "hi", "hi"),
    ],
    ids=["english", "hindi-auto-detect", "hinglish-hindi-hint"],
)
def test_real_cpu_asr_sample(loaded_whisper, filename, language_hint, expected_language):
    """Confirm each licensed sample is decoded and yields non-empty model speech."""
    result = asyncio.run(
        loaded_whisper.transcribe((SAMPLES / filename).read_bytes(), language_hint=language_hint)
    )
    print(
        f"sample={filename} hint={language_hint or 'auto'} detected={result.language} "
        f"duration={result.duration:.2f}s processing={result.processing_time_seconds:.2f}s"
    )
    assert result.language == expected_language
    assert result.text.strip()
    assert result.segments

"""Common interface for interchangeable automatic speech recognition engines."""

from abc import ABC, abstractmethod

from app.schemas.asr import ASRResult


class ASREngine(ABC):
    """Lifecycle and transcription contract used by the application layer."""

    @abstractmethod
    async def initialize(self) -> None:
        """Load model resources once before the service accepts requests."""

    @abstractmethod
    async def transcribe(self, audio: bytes, language_hint: str | None = None) -> ASRResult:
        """Transcribe encoded audio bytes into text and timestamped segments."""

    async def transcribe_window(
        self, audio: bytes, *, window_seconds: float, language_hint: str | None = None
    ) -> ASRResult:
        """Transcribe a rolling tail window; engines may override to crop decoded PCM."""
        return await self.transcribe(audio, language_hint)

    @abstractmethod
    async def close(self) -> None:
        """Release model and inference resources."""

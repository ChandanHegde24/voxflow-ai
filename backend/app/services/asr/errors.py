"""Stable ASR domain errors shared by engine implementations and API routes."""


class ASRError(Exception):
    """Base class for safe, user-facing transcription errors."""


class UnsupportedAudioError(ASRError):
    """The upload is not a decodable audio file or has no audio stream."""


class AudioTooLongError(ASRError):
    """The decoded audio exceeds the configured duration limit."""


class EmptyAudioError(ASRError):
    """The input contains no decodable samples."""


class InvalidLanguageHintError(ASRError):
    """The language hint is not a Whisper language code."""


class ModelInitializationError(ASRError):
    """The configured ASR model could not be loaded or is unavailable."""


class InferenceTimeoutError(ASRError):
    """ASR inference exceeded its configured service deadline."""

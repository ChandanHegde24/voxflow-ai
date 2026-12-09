"""Environment-backed application settings."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "VoxFlow AI"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"
    host: str = "0.0.0.0"
    port: int = 8000
    database_url: str = "postgresql+psycopg://voxflow:voxflow@localhost:5432/voxflow"
    model_size: str = "base"
    device: str = "cpu"
    compute_type: str = "int8"
    asr_concurrency: int = 1
    audio_max_file_bytes: int = 25 * 1024 * 1024
    audio_max_duration_seconds: int = 600
    audio_vad_filter: bool = True
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]
    log_level: str = "INFO"

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[3] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def split_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("model_size")
    @classmethod
    def validate_model_size(cls, value: str) -> str:
        if value not in {"tiny", "base", "small", "medium", "large-v3", "large-v3-turbo"}:
            raise ValueError("MODEL_SIZE must name a supported Faster-Whisper model size.")
        return value

    @field_validator("device")
    @classmethod
    def validate_device(cls, value: str) -> str:
        if value not in {"cpu", "cuda"}:
            raise ValueError("DEVICE must be either 'cpu' or 'cuda'.")
        return value

    @field_validator("asr_concurrency")
    @classmethod
    def validate_asr_concurrency(cls, value: int) -> int:
        if value < 1:
            raise ValueError("ASR_CONCURRENCY must be at least 1.")
        return value

    @field_validator("audio_max_file_bytes", "audio_max_duration_seconds")
    @classmethod
    def validate_audio_limits(cls, value: int) -> int:
        if value < 1:
            raise ValueError("Audio file and duration limits must be positive.")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()

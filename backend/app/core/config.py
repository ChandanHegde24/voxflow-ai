"""Environment-backed application settings."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "VoxFlow AI"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"
    host: str = "0.0.0.0"
    port: int = 8000
    database_url: str = "postgresql+psycopg://voxflow:voxflow@localhost:5432/voxflow"
    database_pool_size: int = 5
    database_max_overflow: int = 5
    database_pool_timeout_seconds: int = 10
    database_pool_recycle_seconds: int = 1800
    model_size: str = "base"
    device: str = "cpu"
    compute_type: str = "int8"
    asr_concurrency: int = 1
    asr_model_init_timeout_seconds: int = 840
    asr_inference_timeout_seconds: int = 300
    audio_max_file_bytes: int = 25 * 1024 * 1024
    audio_max_duration_seconds: int = 600
    audio_vad_filter: bool = True
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]
    log_level: str = "INFO"
    auth_jwt_secret: SecretStr | None = None
    auth_access_token_minutes: int = 15
    auth_refresh_token_days: int = 14
    auth_cookie_secure: bool = False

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

    @field_validator("database_url", mode="before")
    @classmethod
    def use_psycopg_driver(cls, value: object) -> object:
        """Use the installed psycopg 3 driver for Render's PostgreSQL URLs."""
        if isinstance(value, str):
            if value.startswith("postgres://"):
                return "postgresql+psycopg://" + value.removeprefix("postgres://")
            if value.startswith("postgresql://"):
                return "postgresql+psycopg://" + value.removeprefix("postgresql://")
        return value

    @model_validator(mode="after")
    def validate_security_settings(self) -> "Settings":
        if "*" in self.cors_origins:
            raise ValueError(
                "CORS_ORIGINS must list explicit origins when credentials are enabled."
            )
        if self.app_env.lower() in {"production", "prod"} and not self.auth_cookie_secure:
            raise ValueError("AUTH_COOKIE_SECURE must be enabled in production.")
        if self.auth_access_token_minutes < 1 or self.auth_refresh_token_days < 1:
            raise ValueError("Authentication token lifetimes must be positive.")
        return self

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

    @field_validator(
        "database_pool_size",
        "database_max_overflow",
        "database_pool_timeout_seconds",
        "database_pool_recycle_seconds",
        "asr_model_init_timeout_seconds",
        "asr_inference_timeout_seconds",
    )
    @classmethod
    def validate_positive_runtime_limits(cls, value: int) -> int:
        if value < 1:
            raise ValueError("Runtime limit settings must be positive.")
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

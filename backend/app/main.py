"""FastAPI application factory and process lifecycle."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.api.routes.health import router as health_router
from app.api.routes.websocket_transcriptions import router as websocket_transcriptions_router
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.db.session import dispose_engine
from app.middleware.request_context import RequestContextMiddleware
from app.middleware.trusted_origin import TrustedOriginMiddleware
from app.services.asr.whisper_service import WhisperService
from app.utils.logging import configure_logging

settings = get_settings()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Initialize process-wide resources and release them on shutdown."""
    configure_logging(settings.log_level)
    logger.info("Application startup", extra={"environment": settings.app_env})
    engine = getattr(application.state, "asr_engine", None)
    if engine is None:
        factory = getattr(application.state, "asr_service_factory", None)
        engine = (
            factory()
            if factory
            else WhisperService(
                model_size=settings.model_size,
                device=settings.device,
                compute_type=settings.compute_type,
                concurrency=settings.asr_concurrency,
                max_duration_seconds=settings.audio_max_duration_seconds,
                vad_filter=settings.audio_vad_filter,
                model_init_timeout_seconds=settings.asr_model_init_timeout_seconds,
                inference_timeout_seconds=settings.asr_inference_timeout_seconds,
            )
        )
        application.state.asr_engine = engine
    try:
        await engine.initialize()
        yield
    finally:
        await engine.close()
        application.state.asr_engine = None
        dispose_engine()
        logger.info("Application shutdown")


def create_app() -> FastAPI:
    """Build the application with configured middleware, routers, and handlers."""
    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )
    application.add_middleware(RequestContextMiddleware)
    application.add_middleware(TrustedOriginMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )
    register_exception_handlers(application)
    application.include_router(health_router, prefix="/api")
    application.include_router(api_router, prefix=settings.api_v1_prefix)
    application.include_router(websocket_transcriptions_router)
    return application


app = create_app()

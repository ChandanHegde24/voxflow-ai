"""Service liveness endpoints."""

import logging

from fastapi import APIRouter, HTTPException, Query, Request
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.health import HealthResponse
from app.services.health import get_health_status

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/health", response_model=HealthResponse, summary="Check API liveness")
async def health_check(include_details: bool = Query(default=False)) -> HealthResponse:
    """Report that this API process is able to serve requests.

    This is a liveness check; it does not claim that PostgreSQL or a model worker
    is ready, since those dependencies are not initialized in this phase.
    """
    return get_health_status(include_details=include_details)


@router.get("/ready", response_model=HealthResponse, summary="Check API readiness")
async def readiness_check(request: Request) -> HealthResponse:
    """Require an initialized ASR engine and a reachable database before traffic."""
    if getattr(request.app.state, "asr_engine", None) is None:
        raise HTTPException(status_code=503, detail="Speech recognition is not ready.")
    try:
        from app.db.session import get_engine

        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        logger.exception("Readiness database check failed")
        raise HTTPException(status_code=503, detail="Database is not ready.") from exc
    return get_health_status()

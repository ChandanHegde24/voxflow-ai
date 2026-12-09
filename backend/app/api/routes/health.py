"""Service liveness endpoints."""

from fastapi import APIRouter, Query

from app.schemas.health import HealthResponse
from app.services.health import get_health_status

router = APIRouter()


@router.get("/health", response_model=HealthResponse, summary="Check API liveness")
async def health_check(include_details: bool = Query(default=False)) -> HealthResponse:
    """Report that this API process is able to serve requests.

    This is a liveness check; it does not claim that PostgreSQL or a model worker
    is ready, since those dependencies are not initialized in this phase.
    """
    return get_health_status(include_details=include_details)

"""Health-related application service logic."""

from app.core.config import get_settings
from app.schemas.health import HealthResponse


def get_health_status(include_details: bool = False) -> HealthResponse:
    """Create the process liveness response, optionally including safe metadata."""
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        environment=settings.app_env if include_details else None,
    )

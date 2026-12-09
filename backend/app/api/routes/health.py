"""Process liveness endpoint."""

from fastapi import APIRouter

router = APIRouter()


@router.get("/health/live")
def live() -> dict[str, str]:
    """Report that the API process can respond. Dependency readiness is not asserted."""
    return {"status": "alive"}

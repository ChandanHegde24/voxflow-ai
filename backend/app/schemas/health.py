"""Health response schemas."""

from typing import Literal

from pydantic import BaseModel, ConfigDict


class HealthResponse(BaseModel):
    """Public liveness response without dependency or deployment secrets."""

    model_config = ConfigDict(frozen=True)

    status: Literal["ok"]
    service: str
    environment: str | None = None

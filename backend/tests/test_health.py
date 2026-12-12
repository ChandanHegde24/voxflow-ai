"""Tests for service health routes and standard request error handling."""

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError

from app.main import app


def test_unversioned_health_reports_liveness() -> None:
    """The public health endpoint is independent of database availability."""
    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "VoxFlow AI",
        "environment": None,
    }
    assert response.headers["x-request-id"]


def test_versioned_health_route_is_available() -> None:
    """Health is also discoverable under the versioned API namespace."""
    with TestClient(app) as client:
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_readiness_requires_model_and_database(monkeypatch) -> None:
    """Render readiness only succeeds when startup loaded ASR and PostgreSQL responds."""
    engine = create_engine("sqlite+pysqlite:///:memory:")
    monkeypatch.setattr("app.db.session.get_engine", lambda: engine)
    try:
        with TestClient(app) as client:
            response = client.get("/api/ready")
        assert response.status_code == 200
        assert response.json()["status"] == "ok"
    finally:
        engine.dispose()


def test_readiness_reports_database_outage(monkeypatch) -> None:
    """A database outage prevents Render from routing production traffic."""

    def unavailable_engine():
        raise OperationalError("SELECT 1", {}, RuntimeError("database unavailable"))

    monkeypatch.setattr("app.db.session.get_engine", unavailable_engine)
    with TestClient(app) as client:
        response = client.get("/api/ready")

    assert response.status_code == 503
    assert response.json()["error"]["message"] == "Database is not ready."


def test_health_query_validation_uses_error_envelope() -> None:
    """FastAPI query validation returns the project's safe error contract."""
    with TestClient(app) as client:
        response = client.get("/api/health?include_details=not-a-boolean")

    assert response.status_code == 422
    body = response.json()["error"]
    assert body["code"] == "VALIDATION_ERROR"
    assert body["request_id"] == response.headers["x-request-id"]


def test_not_found_uses_error_envelope() -> None:
    """Unknown paths are returned in the centralized error shape."""
    with TestClient(app) as client:
        response = client.get("/api/v1/unknown")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "HTTP_ERROR"

"""Security tests for credentials, token rotation, and account isolation."""

from collections.abc import Generator

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from starlette.testclient import WebSocketDenialResponse

from app.api.dependencies import get_db
from app.db.base import Base
from app.main import app
from app.services.rate_limit import SlidingWindowLimiter


@pytest.fixture
def auth_client(monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    """Use an isolated SQL database and a test-only signing secret."""
    monkeypatch.setenv("AUTH_JWT_SECRET", "test-only-signing-key-with-at-least-32-bytes")
    from app.core.config import get_settings

    get_settings.cache_clear()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)

    def override_db() -> Generator[Session, None, None]:
        with Session(engine, expire_on_commit=False) as session:
            try:
                yield session
                session.commit()
            except Exception:
                session.rollback()
                raise

    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(engine)
        engine.dispose()
        get_settings.cache_clear()


def _register(client: TestClient, email: str) -> dict[str, object]:
    response = client.post(
        "/api/v1/auth/register", json={"email": email, "password": "correct horse battery"}
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_registration_argon2_login_and_logout(auth_client: TestClient) -> None:
    client = auth_client
    account = _register(client, "person@example.com")
    assert account["email"] == "person@example.com"
    assert "password" not in account and "password_hash" not in account
    assert "voxflow_access" in client.cookies

    from app.db.session import get_db
    from app.models import User

    # The response never includes the stored hash; Argon2's PHC string is the only persisted form.
    override = app.dependency_overrides[get_db]
    generator = override()
    session = next(generator)
    user = session.query(User).filter_by(email="person@example.com").one()
    assert user.password_hash.startswith("$argon2id$")
    generator.close()

    bad = client.post(
        "/api/v1/auth/login", json={"email": "person@example.com", "password": "incorrect"}
    )
    assert bad.status_code == 401
    wrong = client.post(
        "/api/v1/auth/login",
        json={"email": "person@example.com", "password": "not-the-correct-password"},
    )
    assert wrong.status_code == 401
    unknown = client.post(
        "/api/v1/auth/login",
        json={"email": "missing@example.com", "password": "not-the-correct-password"},
    )
    assert unknown.status_code == wrong.status_code
    assert unknown.json()["error"]["message"] == wrong.json()["error"]["message"]
    signed_in = client.post(
        "/api/v1/auth/login",
        json={"email": "PERSON@example.com", "password": "correct horse battery"},
    )
    assert signed_in.status_code == 200
    assert client.get("/api/v1/transcriptions").status_code == 200
    old_access = client.cookies.get("voxflow_access")
    assert client.post("/api/v1/auth/logout").status_code == 204
    client.cookies.set("voxflow_access", str(old_access), path="/")
    assert client.get("/api/v1/transcriptions").status_code == 401


def test_refresh_rotation_and_replay_rejection(auth_client: TestClient) -> None:
    client = auth_client
    _register(client, "rotate@example.com")
    previous_refresh = client.cookies.get("voxflow_refresh")
    rotated = client.post("/api/v1/auth/refresh")
    assert rotated.status_code == 200
    assert client.cookies.get("voxflow_refresh") != previous_refresh

    client.cookies.set("voxflow_refresh", str(previous_refresh), path="/api/v1/auth")
    replay = client.post("/api/v1/auth/refresh")
    assert replay.status_code == 401


def test_cross_user_transcription_access_is_hidden(auth_client: TestClient) -> None:
    client = auth_client
    _register(client, "owner@example.com")
    created = client.post(
        "/api/v1/transcriptions",
        json={"original_text": "Private owner text", "language": "en", "duration": 2.0},
    )
    assert created.status_code == 201
    transcript_id = created.json()["id"]

    other = TestClient(app)
    try:
        _register(other, "other@example.com")
        assert other.get(f"/api/v1/transcriptions/{transcript_id}").status_code == 404
        assert (
            other.put(
                f"/api/v1/transcriptions/{transcript_id}", json={"title": "stolen"}
            ).status_code
            == 404
        )
        assert other.delete(f"/api/v1/transcriptions/{transcript_id}").status_code == 404
        assert other.get("/api/v1/transcriptions").json()["total"] == 0
    finally:
        other.close()


def test_unknown_browser_origin_is_rejected(auth_client: TestClient) -> None:
    response = auth_client.post(
        "/api/v1/auth/register",
        headers={"Origin": "https://attacker.invalid"},
        json={"email": "origin@example.com", "password": "correct horse battery"},
    )
    assert response.status_code == 403


def test_websocket_rejects_missing_credentials(auth_client: TestClient) -> None:
    with pytest.raises(WebSocketDenialResponse) as denied:
        with auth_client.websocket_connect("/ws/transcribe"):
            pytest.fail("An unauthenticated WebSocket must not be accepted.")
    assert getattr(denied.value, "status_code", None) == 401


def test_auth_rate_limiter_returns_429_after_limit() -> None:
    limiter = SlidingWindowLimiter()
    limiter.check("login:test", limit=2)
    limiter.check("login:test", limit=2)
    with pytest.raises(HTTPException) as limited:
        limiter.check("login:test", limit=2)
    assert limited.value.status_code == 429
    assert limited.value.headers == {"Retry-After": "60"}

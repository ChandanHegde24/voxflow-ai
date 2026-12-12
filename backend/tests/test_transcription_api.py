"""HTTP integration tests for transcription history and owner isolation."""

from collections.abc import Generator
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api.dependencies import get_current_user_id
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import User
from tests.conftest import FakeASREngine


@pytest.fixture(name="api_client")
def api_client() -> Generator[tuple[TestClient, dict[str, UUID]], None, None]:
    """Run the real routes against an isolated relational test database."""
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record) -> None:  # type: ignore[no-untyped-def]
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    identity = {"user_id": uuid4()}

    def override_db() -> Generator[Session, None, None]:
        with Session(engine, expire_on_commit=False) as session:
            try:
                yield session
                session.commit()
            except Exception:
                session.rollback()
                raise

    def override_identity() -> UUID:
        return identity["user_id"]

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user_id] = override_identity
    with Session(engine, expire_on_commit=False) as session:
        user = User(id=identity["user_id"], email="history@example.com", password_hash="test")
        other = User(id=uuid4(), email="other@example.com", password_hash="test")
        session.add_all([user, other])
        session.commit()
        other_id = other.id
    try:
        with TestClient(app) as client:
            yield client, {"owner": identity["user_id"], "other": other_id}
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(engine)
        engine.dispose()


def test_transcription_history_endpoints_and_filters(
    api_client: tuple[TestClient, dict[str, UUID]],
) -> None:
    client, _users = api_client
    first = client.post(
        "/api/v1/transcriptions",
        json={
            "title": "Team meeting",
            "original_text": "नमस्ते, let's discuss the roadmap",
            "edited_text": "Namaste, let's discuss the roadmap",
            "language": "hi-en",
            "duration": 45.25,
        },
    )
    second = client.post(
        "/api/v1/transcriptions",
        json={
            "title": "Interview",
            "original_text": "The deployment is ready",
            "language": "en",
            "duration": 10,
        },
    )

    assert first.status_code == 201
    assert second.status_code == 201
    first_record = first.json()
    transcription_id = first_record["id"]
    assert first_record["status"] == "completed"
    assert first_record["edited_text"].startswith("Namaste")

    dashboard = client.get("/api/v1/transcriptions/dashboard")
    assert dashboard.status_code == 200
    assert dashboard.json()["total_transcriptions"] == 2
    assert dashboard.json()["total_duration_seconds"] == 55.25
    assert {item["language"]: item["count"] for item in dashboard.json()["languages"]} == {
        "hi-en": 1,
        "en": 1,
    }
    assert len(dashboard.json()["recent_transcriptions"]) == 2

    history = client.get("/api/v1/transcriptions?limit=1&offset=0")
    assert history.status_code == 200
    assert history.json()["total"] == 2
    assert len(history.json()["items"]) == 1

    searched = client.get("/api/v1/transcriptions?search=roadmap&language=hi-en")
    assert searched.json()["total"] == 1
    assert searched.json()["items"][0]["id"] == transcription_id
    assert client.get(f"/api/v1/transcriptions/{transcription_id}").status_code == 200

    edited = client.put(
        f"/api/v1/transcriptions/{transcription_id}",
        json={"title": "Updated meeting", "edited_text": "Updated final text"},
    )
    assert edited.status_code == 200
    assert edited.json()["title"] == "Updated meeting"
    assert edited.json()["edited_text"] == "Updated final text"

    deleted = client.delete(f"/api/v1/transcriptions/{transcription_id}")
    assert deleted.status_code == 204
    assert client.get(f"/api/v1/transcriptions/{transcription_id}").status_code == 404


def test_transcription_api_validation_and_user_isolation(
    api_client: tuple[TestClient, dict[str, UUID]],
) -> None:
    client, users = api_client
    invalid = client.post("/api/v1/transcriptions", json={"title": "missing required fields"})
    assert invalid.status_code == 422

    created = client.post(
        "/api/v1/transcriptions",
        json={"original_text": "Owner-only text", "language": "en", "duration": 3.0},
    )
    transcription_id = created.json()["id"]

    # Simulate a separately authenticated principal; record existence stays hidden.
    client.app.dependency_overrides[get_current_user_id] = lambda: users["other"]
    assert client.get(f"/api/v1/transcriptions/{transcription_id}").status_code == 404
    assert (
        client.put(
            f"/api/v1/transcriptions/{transcription_id}", json={"title": "unauthorized"}
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/transcriptions/{transcription_id}").status_code == 404
    assert client.get("/api/v1/transcriptions").json()["total"] == 0
    assert client.get("/api/v1/transcriptions/dashboard").json() == {
        "total_transcriptions": 0,
        "total_duration_seconds": 0.0,
        "languages": [],
        "recent_transcriptions": [],
    }


def test_uploaded_audio_uses_asr_service_and_persists_history(
    api_client: tuple[TestClient, dict[str, UUID]],
) -> None:
    client, _users = api_client
    response = client.post(
        "/api/v1/transcriptions/audio",
        files={"audio": ("sample.wav", b"test audio bytes", "audio/wav")},
        data={"title": "Audio upload", "language_hint": "en"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["text"] == "Test transcript"
    assert payload["language"] == "en"
    assert payload["segments"][0]["start"] == 0
    assert payload["transcription_id"]
    stored = client.get(f"/api/v1/transcriptions/{payload['transcription_id']}")
    assert stored.status_code == 200
    assert stored.json()["original_text"] == "Test transcript"


def test_invalid_audio_is_rejected_with_unsupported_media_status(
    api_client: tuple[TestClient, dict[str, UUID]], monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services.asr.errors import UnsupportedAudioError

    client, _users = api_client

    async def reject_audio(_engine, _audio: bytes, language_hint: str | None = None):
        raise UnsupportedAudioError("The uploaded file is unsupported or corrupted.")

    monkeypatch.setattr(FakeASREngine, "transcribe", reject_audio)
    response = client.post(
        "/api/v1/transcriptions/audio",
        files={"audio": ("broken.wav", b"not an audio container", "audio/wav")},
    )

    assert response.status_code == 415
    assert response.json()["error"]["message"] == "The uploaded file is unsupported or corrupted."


def test_transcription_endpoints_fail_closed_without_authenticated_principal(
    api_client: tuple[TestClient, dict[str, UUID]],
) -> None:
    client, _users = api_client
    # Keep the isolated test database override but remove the authenticated test principal.
    client.app.dependency_overrides.pop(get_current_user_id)
    response = client.get("/api/v1/transcriptions")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"

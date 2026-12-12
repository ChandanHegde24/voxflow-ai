"""Database model and owner-scoped service tests using an isolated SQLite database."""

from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models import Transcription, User
from app.schemas.transcriptions import TranscriptionCreate, TranscriptionUpdate
from app.schemas.users import UserCreate
from app.services.transcriptions import (
    create_transcription,
    delete_transcription,
    get_transcription,
    list_transcriptions,
    update_transcription,
)
from app.services.users import create_user
from app.utils.security import verify_password


@pytest.fixture
def session() -> Session:
    """Create an isolated SQLAlchemy database and enable SQLite FK checks."""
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
    with Session(engine, expire_on_commit=False) as db:
        yield db
    Base.metadata.drop_all(engine)
    engine.dispose()


def make_user(session: Session, email: str) -> User:
    """Create a test account through the same service used by the application."""
    return create_user(session, UserCreate(email=email, password="safe-test-password-123"))


def test_password_is_hashed_and_user_response_does_not_expose_it(session: Session) -> None:
    user = make_user(session, "Person@Example.com")

    assert user.email == "person@example.com"
    assert user.password_hash != "safe-test-password-123"
    assert verify_password("safe-test-password-123", user.password_hash)
    assert not verify_password("wrong-password", user.password_hash)


def test_transcription_crud_is_scoped_to_owner(session: Session) -> None:
    owner = make_user(session, "owner@example.com")
    another_user = make_user(session, "another@example.com")
    transcription = create_transcription(
        session,
        owner.id,
        TranscriptionCreate(
            title="Planning call",
            original_text="नमस्ते, let's begin.",
            language="hi-en",
            duration="12.250",
            status="completed",
        ),
    )

    assert get_transcription(session, owner.id, transcription.id) == transcription
    assert get_transcription(session, another_user.id, transcription.id) is None
    assert [row.id for row in list_transcriptions(session, owner.id)[0]] == [transcription.id]
    assert list_transcriptions(session, another_user.id)[0] == []
    assert (
        update_transcription(
            session,
            another_user.id,
            transcription.id,
            TranscriptionUpdate(title="stolen"),
        )
        is None
    )
    assert delete_transcription(session, another_user.id, transcription.id) is False

    edited = update_transcription(
        session,
        owner.id,
        transcription.id,
        TranscriptionUpdate(edited_text="नमस्ते, let's start."),
    )
    assert edited is not None
    assert edited.original_text == "नमस्ते, let's begin."
    assert edited.edited_text == "नमस्ते, let's start."
    assert delete_transcription(session, owner.id, transcription.id)
    assert get_transcription(session, owner.id, transcription.id) is None


def test_unique_email_and_foreign_key_are_enforced(session: Session) -> None:
    make_user(session, "duplicate@example.com")
    with pytest.raises(IntegrityError):
        make_user(session, "DUPLICATE@example.com")

    session.rollback()
    with pytest.raises(IntegrityError):
        create_transcription(
            session,
            uuid4(),
            TranscriptionCreate(original_text="orphan", language="en", duration=1),
        )
    session.rollback()


def test_models_have_owner_query_indexes(session: Session) -> None:
    assert User.__table__.c.email.unique is True
    assert {index.name for index in Transcription.__table__.indexes} >= {
        "ix_transcriptions_user_created",
        "ix_transcriptions_user_status",
    }
    assert session.scalar(select(User.id)) is None

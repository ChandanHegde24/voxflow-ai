"""Account registration, login, and revocable refresh-session operations."""

from datetime import UTC, datetime, timedelta
import hashlib
import secrets
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import AuthSession, User
from app.schemas.users import UserCreate
from app.utils.security import create_access_token, hash_password, verify_password

_DUMMY_PASSWORD_HASH = hash_password("non-account-password-used-for-timing-equalization")


class EmailAlreadyRegistered(Exception):
    """Raised when a normalized email already owns an account."""


class InvalidCredentials(Exception):
    """Raised for any invalid login credential without identifying the field."""


class InvalidRefreshToken(Exception):
    """Raised for an expired, revoked, or unknown refresh token."""


def register_user(session: Session, values: UserCreate) -> User:
    """Create a user with an Argon2 password digest."""
    user = User(email=values.email, password_hash=hash_password(values.password.get_secret_value()))
    session.add(user)
    try:
        session.flush()
    except IntegrityError as exc:
        session.rollback()
        raise EmailAlreadyRegistered from exc
    return user


def _new_session(session: Session, user: User) -> tuple[AuthSession, str, str]:
    settings = get_settings()
    raw_refresh = secrets.token_urlsafe(48)
    auth_session = AuthSession(
        id=uuid4(),
        user_id=user.id,
        refresh_token_hash=hashlib.sha256(raw_refresh.encode()).hexdigest(),
        expires_at=datetime.now(UTC) + timedelta(days=settings.auth_refresh_token_days),
        created_at=datetime.now(UTC),
    )
    session.add(auth_session)
    session.flush()
    return auth_session, create_access_token(user.id, auth_session.id), raw_refresh


def login(session: Session, email: str, password: str) -> tuple[User, AuthSession, str, str]:
    """Authenticate credentials and open a new server-tracked login session."""
    user = session.scalar(select(User).where(User.email == email))
    candidate_hash = user.password_hash if user is not None else _DUMMY_PASSWORD_HASH
    if not verify_password(password, candidate_hash) or user is None:
        raise InvalidCredentials
    auth_session, access, refresh = _new_session(session, user)
    session.flush()
    return user, auth_session, access, refresh


def rotate_refresh(session: Session, refresh_token: str) -> tuple[User, AuthSession, str, str]:
    """Revoke a refresh credential after one use and issue a replacement pair."""
    digest = hashlib.sha256(refresh_token.encode()).hexdigest()
    auth_session = session.scalar(
        select(AuthSession).where(AuthSession.refresh_token_hash == digest).with_for_update()
    )
    now = datetime.now(UTC)
    if auth_session is None or auth_session.revoked_at is not None:
        raise InvalidRefreshToken
    expiry = auth_session.expires_at
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=UTC)
    if expiry <= now:
        raise InvalidRefreshToken
    user = session.get(User, auth_session.user_id)
    if user is None:
        raise InvalidRefreshToken
    auth_session.revoked_at = now
    new_session, access, replacement = _new_session(session, user)
    session.flush()
    return user, new_session, access, replacement


def revoke_session(session: Session, auth_session_id: UUID) -> None:
    """Revoke a session, which also invalidates its access JWT."""
    auth_session = session.get(AuthSession, auth_session_id)
    if auth_session is not None and auth_session.revoked_at is None:
        auth_session.revoked_at = datetime.now(UTC)


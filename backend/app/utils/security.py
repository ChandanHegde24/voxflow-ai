"""Password hashing and signed access-token helpers."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import get_settings

_password_hasher = PasswordHasher()
_JWT_ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    """Hash a password with Argon2id using the library's current safe defaults."""
    return _password_hasher.hash(password)


def verify_password(password: str, encoded_hash: str) -> bool:
    """Verify a password without revealing whether parsing or comparison failed."""
    try:
        return _password_hasher.verify(encoded_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError, ValueError):
        return False


def _secret() -> str:
    configured = get_settings().auth_jwt_secret
    if configured is None or len(configured.get_secret_value().encode("utf-8")) < 32:
        raise RuntimeError("Authentication signing key is not configured.")
    return configured.get_secret_value()


def create_access_token(user_id: UUID, session_id: UUID) -> str:
    """Create a short-lived access JWT bound to a revocable server session."""
    now = datetime.now(UTC)
    expires = now + timedelta(minutes=get_settings().auth_access_token_minutes)
    return jwt.encode(
        {"sub": str(user_id), "sid": str(session_id), "typ": "access", "iat": now, "exp": expires},
        _secret(),
        algorithm=_JWT_ALGORITHM,
    )


def decode_access_token(token: str) -> tuple[UUID, UUID]:
    """Validate token signature, algorithm, expiry, and access-token purpose."""
    claims = jwt.decode(
        token,
        _secret(),
        algorithms=[_JWT_ALGORITHM],
        options={"require": ["sub", "sid", "exp", "iat"]},
    )
    if claims.get("typ") != "access":
        raise jwt.InvalidTokenError("Wrong token purpose")
    return UUID(claims["sub"]), UUID(claims["sid"])

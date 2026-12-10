"""FastAPI dependencies shared by route modules."""

from datetime import UTC, datetime
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request, WebSocket, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import AuthSession
from app.core.config import get_settings
from app.utils.security import decode_access_token


def _verified_user_id(token: str | None, session: Session) -> UUID:
    if not token:
        raise ValueError("missing")
    user_id, session_id = decode_access_token(token)
    auth_session = session.scalar(
        select(AuthSession).where(
            AuthSession.id == session_id,
            AuthSession.user_id == user_id,
            AuthSession.revoked_at.is_(None),
        )
    )
    if auth_session is None:
        raise ValueError("inactive")
    expiry = auth_session.expires_at
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=UTC)
    if expiry <= datetime.now(UTC):
        raise ValueError("expired")
    return user_id


def get_current_user_id(request: Request, session: Session = Depends(get_db)) -> UUID:
    """Return only the principal verified from a signed, active session token."""
    try:
        return _verified_user_id(request.cookies.get("voxflow_access"), session)
    except (ValueError, jwt.InvalidTokenError, RuntimeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication is required.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None


def get_websocket_user_id(websocket: WebSocket, session: Session = Depends(get_db)) -> UUID:
    """Verify the HTTP-only session cookie for a WebSocket upgrade."""
    origin = websocket.headers.get("origin")
    if origin is not None and origin not in get_settings().cors_origins:
        raise HTTPException(status_code=403, detail="WebSocket origin is not allowed.")
    try:
        token = websocket.cookies.get("voxflow_access")
        return _verified_user_id(token, session)
    except (ValueError, jwt.InvalidTokenError, RuntimeError):
        raise HTTPException(status_code=401, detail="Authentication is required.") from None

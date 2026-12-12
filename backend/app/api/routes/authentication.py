"""Registration, login, refresh rotation, and logout endpoints."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.api.dependencies import get_current_user_id
from app.core.config import get_settings
from app.db.session import get_db
from app.schemas.users import LoginRequest, UserCreate, UserRead
from app.services import authentication as service
from app.services.rate_limit import limit_auth_attempts

router = APIRouter(prefix="/auth", tags=["authentication"])
Database = Annotated[Session, Depends(get_db)]


def _set_session_cookies(response: Response, access: str, refresh: str) -> None:
    settings = get_settings()
    response.set_cookie(
        "voxflow_access",
        access,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite="lax",
        max_age=settings.auth_access_token_minutes * 60,
        path="/",
    )
    response.set_cookie(
        "voxflow_refresh",
        refresh,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite="strict",
        max_age=settings.auth_refresh_token_days * 86400,
        path="/api/v1/auth",
    )


def _clear_session_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        "voxflow_access",
        path="/",
        secure=settings.auth_cookie_secure,
        httponly=True,
        samesite="lax",
    )
    response.delete_cookie(
        "voxflow_refresh",
        path="/api/v1/auth",
        secure=settings.auth_cookie_secure,
        httponly=True,
        samesite="strict",
    )


def _check_limit(request: Request, limit: int) -> None:
    limit_auth_attempts(request, limit=limit)


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def register(
    values: UserCreate, request: Request, response: Response, session: Database
) -> UserRead:
    """Create an account and start its first authenticated session."""
    _check_limit(request, 5)
    try:
        user = await run_in_threadpool(service.register_user, session, values)
        _auth_session, access, refresh = await run_in_threadpool(
            service._new_session, session, user
        )
        await run_in_threadpool(session.commit)
    except service.EmailAlreadyRegistered:
        raise HTTPException(
            status_code=409, detail="An account with this email already exists."
        ) from None
    except RuntimeError:
        session.rollback()
        raise HTTPException(status_code=503, detail="Authentication is not configured.") from None
    _set_session_cookies(response, access, refresh)
    return UserRead.model_validate(user)


@router.post("/login", response_model=UserRead)
async def login(
    values: LoginRequest, request: Request, response: Response, session: Database
) -> UserRead:
    """Authenticate credentials and establish a fresh session cookie pair."""
    _check_limit(request, 10)
    try:
        user, _auth_session, access, refresh = await run_in_threadpool(
            service.login, session, values.email, values.password.get_secret_value()
        )
        await run_in_threadpool(session.commit)
    except service.InvalidCredentials:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None
    except RuntimeError:
        session.rollback()
        raise HTTPException(status_code=503, detail="Authentication is not configured.") from None
    _set_session_cookies(response, access, refresh)
    return UserRead.model_validate(user)


@router.post("/refresh", response_model=UserRead)
async def refresh(request: Request, response: Response, session: Database) -> UserRead:
    """Rotate a refresh token exactly once and issue a new access token."""
    _check_limit(request, 20)
    refresh_token = request.cookies.get("voxflow_refresh")
    if not refresh_token:
        _clear_session_cookies(response)
        raise HTTPException(status_code=401, detail="Authentication is required.")
    try:
        user, _auth_session, access, replacement = await run_in_threadpool(
            service.rotate_refresh, session, refresh_token
        )
        await run_in_threadpool(session.commit)
    except service.InvalidRefreshToken:
        session.rollback()
        _clear_session_cookies(response)
        raise HTTPException(status_code=401, detail="Authentication is required.") from None
    except RuntimeError:
        session.rollback()
        raise HTTPException(status_code=503, detail="Authentication is not configured.") from None
    _set_session_cookies(response, access, replacement)
    return UserRead.model_validate(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    session: Database,
    user_id: Annotated[UUID, Depends(get_current_user_id)],
) -> Response:
    """Revoke the current session and clear its browser credentials."""
    token = request.cookies.get("voxflow_access")
    if token:
        from app.utils.security import decode_access_token

        try:
            token_user, session_id = decode_access_token(token)
            if token_user == user_id:
                service.revoke_session(session, session_id)
                await run_in_threadpool(session.commit)
        except Exception:
            session.rollback()
    _clear_session_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response

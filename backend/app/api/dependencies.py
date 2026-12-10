"""FastAPI dependencies shared by route modules."""

from uuid import UUID

from fastapi import HTTPException, Request, WebSocket, status


def get_current_user_id(request: Request) -> UUID:
    """Read the verified account identity attached by authentication middleware.

    The history API fails closed until an authentication layer has validated a
    credential and set ``request.state.user_id``. Client-supplied user IDs are
    never accepted as identity.
    """
    user_id = getattr(request.state, "user_id", None)
    if not isinstance(user_id, UUID):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user_id


def get_websocket_user_id(websocket: WebSocket) -> UUID:
    """Return an identity established by trusted authentication middleware."""
    user_id = websocket.scope.get("state", {}).get("user_id")
    if not isinstance(user_id, UUID):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication is required.")
    return user_id

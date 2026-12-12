"""Reject cross-site browser writes and WebSocket upgrades from unknown origins."""

import json

from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import get_settings


class TrustedOriginMiddleware:
    """Validate browser origins for unsafe HTTP methods and WebSocket handshakes."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        kind = scope["type"]
        if kind not in {"http", "websocket"}:
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers", []))
        origin = headers.get(b"origin")
        method = scope.get("method", "GET")
        should_check = kind == "websocket" or method not in {"GET", "HEAD", "OPTIONS"}
        if should_check and origin is not None:
            decoded = origin.decode("latin-1")
            if decoded not in get_settings().cors_origins:
                if kind == "websocket":
                    await send(
                        {"type": "websocket.close", "code": 4403, "reason": "Origin not allowed"}
                    )
                    return
                body = json.dumps(
                    {
                        "error": {
                            "code": "ORIGIN_NOT_ALLOWED",
                            "message": "Request origin is not allowed.",
                        }
                    }
                ).encode()
                await send(
                    {
                        "type": "http.response.start",
                        "status": 403,
                        "headers": [
                            (b"content-type", b"application/json"),
                            (b"content-length", str(len(body)).encode()),
                        ],
                    }
                )
                await send({"type": "http.response.body", "body": body})
                return
        await self.app(scope, receive, send)

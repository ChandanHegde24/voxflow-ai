"""Small per-process sliding-window limiter for credential endpoints."""

from collections import deque
from threading import Lock
from time import monotonic

from fastapi import HTTPException, Request


class SlidingWindowLimiter:
    """Limit authentication attempts by endpoint and client IP."""

    def __init__(self) -> None:
        self._attempts: dict[str, deque[float]] = {}
        self._lock = Lock()

    def check(self, key: str, *, limit: int, window_seconds: int = 60) -> None:
        now = monotonic()
        with self._lock:
            bucket = self._attempts.setdefault(key, deque())
            while bucket and now - bucket[0] >= window_seconds:
                bucket.popleft()
            if len(bucket) >= limit:
                raise HTTPException(
                    status_code=429,
                    detail="Too many authentication attempts. Please try again later.",
                    headers={"Retry-After": str(window_seconds)},
                )
            bucket.append(now)
            if len(self._attempts) > 10_000:
                self._attempts = {
                    item_key: item
                    for item_key, item in self._attempts.items()
                    if item and now - item[-1] < window_seconds
                }


auth_rate_limiter = SlidingWindowLimiter()


def limit_auth_attempts(request: Request, *, limit: int) -> None:
    """Apply an endpoint-specific rate limit using the socket peer address."""
    client_ip = request.client.host if request.client else "unknown"
    auth_rate_limiter.check(f"{request.url.path}:{client_ip}", limit=limit)

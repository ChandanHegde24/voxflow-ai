"""SQLAlchemy engine and request-scoped session dependency."""

from collections.abc import Generator, Iterator
from contextlib import contextmanager
from threading import Lock

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()
_engine: Engine | None = None
_engine_lock = Lock()


def get_engine() -> Engine:
    """Create the PostgreSQL engine on first database use, not API import."""
    global _engine
    if _engine is None:
        with _engine_lock:
            if _engine is None:
                _engine = create_engine(
                    settings.database_url,
                    pool_pre_ping=True,
                    pool_size=settings.database_pool_size,
                    max_overflow=settings.database_max_overflow,
                    pool_timeout=settings.database_pool_timeout_seconds,
                    pool_recycle=settings.database_pool_recycle_seconds,
                )
    return _engine


def dispose_engine() -> None:
    """Dispose the engine if database access initialized it."""
    global _engine
    with _engine_lock:
        if _engine is not None:
            _engine.dispose()
            _engine = None


def get_db() -> Generator[Session, None, None]:
    """Yield a request-scoped unit of work and commit or roll it back safely."""
    db = sessionmaker(bind=get_engine(), autoflush=False, expire_on_commit=False)()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


@contextmanager
def transaction_scope(session: Session) -> Iterator[None]:
    """Use a transaction or savepoint without committing a caller-owned transaction."""
    if session.in_transaction():
        with session.begin_nested():
            yield
    else:
        with session.begin():
            yield

"""Run the real Alembic chain against an isolated SQLite database."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect


def test_migrations_upgrade_and_downgrade(tmp_path, monkeypatch) -> None:
    database = tmp_path / "migrations.sqlite"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+pysqlite:///{database.as_posix()}")

    from app.core.config import get_settings

    get_settings.cache_clear()
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    try:
        command.upgrade(config, "head")
        engine = create_engine(f"sqlite+pysqlite:///{database.as_posix()}")
        try:
            inspector = inspect(engine)
            assert {"users", "transcriptions", "auth_sessions", "alembic_version"} <= set(
                inspector.get_table_names()
            )
            assert "ix_auth_sessions_user_id" in {
                index["name"] for index in inspector.get_indexes("auth_sessions")
            }
        finally:
            engine.dispose()

        command.downgrade(config, "base")
        engine = create_engine(f"sqlite+pysqlite:///{database.as_posix()}")
        try:
            assert inspect(engine).get_table_names() == ["alembic_version"]
        finally:
            engine.dispose()
    finally:
        get_settings.cache_clear()

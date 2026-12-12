"""Deployment-safe environment normalization tests."""

from app.core.config import Settings


def test_render_postgres_url_uses_installed_psycopg_driver() -> None:
    settings = Settings(database_url="postgresql://voxflow:secret@db.internal:5432/voxflow")

    assert settings.database_url == "postgresql+psycopg://voxflow:secret@db.internal:5432/voxflow"


def test_legacy_postgres_url_uses_installed_psycopg_driver() -> None:
    settings = Settings(database_url="postgres://voxflow:secret@db.internal:5432/voxflow")

    assert settings.database_url == "postgresql+psycopg://voxflow:secret@db.internal:5432/voxflow"

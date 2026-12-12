# PostgreSQL database

The application schema contains `users`, `auth_sessions`, and `transcriptions`. SQLAlchemy models are in `backend/app/models`; Alembic revisions are in `backend/migrations/versions`. See [database design](../docs/database-design.md).

## Local PostgreSQL with Docker Compose

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
notepad .env
docker compose up -d postgres
python -m pip install -e ".\backend[dev,postgres]"
python -m alembic -c backend\alembic.ini upgrade head
```

Set a private local `POSTGRES_PASSWORD` and keep it synchronized with the password in `DATABASE_URL`. The root `.env` is read by backend settings and Compose; never commit it.

## Verify connectivity

With the project virtual environment active:

```powershell
python -c "from sqlalchemy import text; from app.db.session import get_engine; print(get_engine().connect().execute(text('select 1')).scalar_one())"
```

Run this from the repository root. Expected output is `1`. To inspect applied migrations:

```powershell
python -m alembic -c backend\alembic.ini current
```

## Data and verification notes

Passwords are Argon2id hashes. Refresh tokens are stored as SHA-256 digests. Transcription rows reference their owner with a cascading foreign key; application queries also enforce owner scope. Audio and partial hypotheses are not stored in this schema.

The normal automated suite uses isolated SQLite databases. Run migrations and connection/integration checks against PostgreSQL before production releases; SQLite does not verify PostgreSQL-specific behavior.

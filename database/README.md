# PostgreSQL database

The normalized schema has two tables: `users` owns account credentials and timestamps; `transcriptions` stores each owner's transcription fields. See [database-design.md](../docs/database-design.md) for the schema and privacy rules.

## Local initialization

From the repository root in PowerShell:

```powershell
python -m pip install -e ".\backend[dev,postgres]"
Copy-Item .env.example .env
# Change POSTGRES_PASSWORD and make DATABASE_URL use the same local password.
docker compose up -d postgres
Set-Location backend
python -m alembic -c alembic.ini upgrade head
```

The database URL is read from the root `.env` file by Pydantic Settings. Never put production credentials in `.env.example`, source control, or migration files.

## Verify connectivity

With PostgreSQL running and backend dependencies installed, including the optional Psycopg binary extra:

```powershell
python -c "from sqlalchemy import text; from app.db.session import get_engine; print(get_engine().connect().execute(text('select 1')).scalar_one())"
```

Expected output is `1`. The API liveness route intentionally does not connect to the database. To inspect applied migrations, run `..\.venv\Scripts\python.exe -m alembic -c alembic.ini current` from `backend`.

## Transaction and ownership rules

Request sessions commit once on successful completion and roll back on exceptions. Write services use transactions or savepoints and scope every transcription operation by both record ID and owner ID. A future authenticated API must supply the owner ID from the verified principal; it must never trust a client-provided owner ID.

Automated tests use isolated in-memory SQLite databases for fast model, constraint, transaction, and ownership checks. Production and migration verification target PostgreSQL.

# VoxFlow AI Database Design

## Implemented initial schema

The SQLAlchemy/Alembic schema contains `users`, `auth_sessions`, and `transcriptions`. It stores account credentials as Argon2id hashes, revocable login sessions, and completed/editable transcription records. Live partial hypotheses and audio are not persisted by this schema.

## Tables

### `users`

| Column | Type | Rules |
|---|---|---|
| `id` | UUID | Primary key |
| `email` | varchar(320) | Required, unique, normalized to lowercase |
| `password_hash` | varchar(256) | Required; Argon2id hash, never plaintext |
| `created_at`, `updated_at` | timestamptz | Required, UTC |

### `transcriptions`

| Column | Type | Rules |
|---|---|---|
| `id` | UUID | Primary key |
| `user_id` | UUID | Required FK to `users.id`, cascade on user deletion |
| `title` | varchar(200) | Required |
| `original_text` | text | Required model transcript, preserved after edits |
| `edited_text` | text | Nullable user-edited version |
| `language` | varchar(16) | Required language identifier, including `hi`, `en`, or `hinglish` |
| `duration` | numeric(12,3) | Required nonnegative duration in seconds |
| `status` | varchar(32) | Required lifecycle state constrained to supported values |
| `created_at`, `updated_at` | timestamptz | Required, UTC |

Indexes support history pagination by `(user_id, created_at)` and filtering by `(user_id, status)`. Email uniqueness and nonnegative duration/status checks are enforced in the database.

### `auth_sessions`

| Column | Type | Rules |
|---|---|---|
| `id` | UUID | Primary key; referenced by access-token claims |
| `user_id` | UUID | Required FK to `users.id`, cascade on user deletion; indexed |
| `refresh_token_hash` | varchar(64) | Required SHA-256 digest, unique; raw refresh token is never stored |
| `expires_at` | timestamptz | Required refresh-session expiry |
| `revoked_at` | timestamptz | Nullable; revocation invalidates associated access JWTs |
| `created_at` | timestamptz | Required |

## Ownership and transactions

Every transcription service operation takes an owner UUID derived from the validated signed access token and filters by both transcription ID and owner UUID. Reads return no record and deletes report no deletion when the record is not owned by that user. Request payloads do not accept `user_id`. Database sessions commit after successful requests and roll back on failures. Nested service transactions use savepoints when a caller already owns a transaction.

## Migrations and verification

Alembic revisions `0001_initial_schema` and `0002_auth_sessions` create the required tables, constraints, and indexes. Apply revisions with `python -m alembic -c alembic.ini upgrade head` from `backend/`. Migrations should run once during release, before serving new application code. Tests use isolated SQLite for fast integrity and ownership checks; a PostgreSQL deployment should also run the migration and connection check against its configured `DATABASE_URL`.

## Future considerations

Transcript segments, audit events, and full-text search are future schema extensions. They should be introduced with reviewed Alembic revisions when needed.

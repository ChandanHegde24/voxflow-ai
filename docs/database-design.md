# VoxFlow AI database design

The implemented SQLAlchemy/Alembic schema contains `users`, `auth_sessions`, and `transcriptions`. Audio payloads and provisional WebSocket hypotheses are not persisted.

## Tables

### `users`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | UUID | Primary key |
| `email` | varchar(320) | Required, unique, trimmed and lowercased at input |
| `password_hash` | varchar(256) | Argon2id digest; plaintext is not stored |
| `created_at`, `updated_at` | timestamp with time zone | Timestamp mixin |

### `auth_sessions`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | UUID | Primary key; referenced by access token |
| `user_id` | UUID | Required foreign key to `users.id`, cascade on delete, indexed |
| `refresh_token_hash` | varchar(64) | Required, unique SHA-256 digest |
| `expires_at` | timestamp with time zone | Required |
| `revoked_at` | timestamp with time zone | Nullable; revocation invalidates associated access JWT |
| `created_at` | timestamp with time zone | Required |

### `transcriptions`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | UUID | Primary key |
| `user_id` | UUID | Required foreign key to `users.id`, cascade on delete |
| `title` | varchar(200) | Nullable |
| `original_text` | text | Required; model output/source text |
| `edited_text` | text | Nullable user-edited version |
| `language` | varchar(16) | Nullable language identifier |
| `duration` | numeric(12,3) | Nullable, non-negative seconds |
| `status` | varchar(16) | Defaults to `completed`; DB check allows recording, processing, completed, failed, interrupted |
| `created_at`, `updated_at` | timestamp with time zone | Timestamp mixin |

The current create API accepts only `completed` records. The other allowed database status values are not evidence of an implemented asynchronous job lifecycle. Indexes cover `(user_id, created_at)` and `(user_id, status)`.

## Ownership and transactions

Protected API routes derive the owner UUID from the verified access cookie and filter by record ID and owner ID. Request bodies do not accept an authoritative `user_id`. Auth sessions and transcriptions cascade when a user is deleted at the database level; account-deletion functionality is not exposed in the API.

## Migrations and verification

Alembic revisions `0001_initial_schema` and `0002_auth_sessions` define the current schema. From the repository root, apply them with:

```powershell
python -m alembic -c backend\alembic.ini upgrade head
```

Fast tests use isolated SQLite databases. A deployed PostgreSQL database and disposable PostgreSQL integration tests are still needed to verify production driver and migration behavior.

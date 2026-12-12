# VoxFlow AI architecture

This describes the current repository implementation. The application is not a claim of an active hosted service; see the [deployment runbook](deployment.md) and [final audit](final-audit-report.md).

## System overview

```mermaid
flowchart LR
  subgraph Client[Browser]
    UI[React + TypeScript]
    MR[MediaRecorder]
    UI --> MR
  end

  subgraph API[FastAPI process]
    Auth[HTTP-only cookie authentication]
    Routes[REST routes]
    Socket[WebSocket route]
    ASR[Faster-Whisper]
    Decode[PyAV decode and VAD]
    Socket --> ASR
    Routes --> ASR
    ASR --> Decode
  end

  PG[(PostgreSQL)]
  UI -->|HTTPS REST| Routes
  MR -->|ordered WSS frames| Socket
  Auth --> PG
  Routes --> PG
  Socket -->|save on stop| PG
```

For local Docker Compose, Nginx serves the compiled frontend and proxies `/api/` and `/ws/` to the backend container. During Vite development, the browser connects directly to the API using `frontend/.env.local`. Render configuration describes separate static frontend, API, and PostgreSQL services; it does not mean those services are currently deployed.

## Frontend

The React/Vite/TypeScript interface is organized into dashboard, live transcription, history, editor, and settings pages. Shared UI components provide navigation, recording controls, waveform, transcript display, loading/error states, and confirmation dialogs. REST requests use a shared Axios client with credentials; a WebSocket service passes binary MediaRecorder chunks and parses typed server events.

There is no sign-up/sign-in screen in the frontend. The backend auth routes exist, but the user must already have an authenticated browser cookie to use protected dashboard, history, and recording routes.

## Backend

FastAPI exposes separate route modules for authentication, health/readiness, transcription history/audio, and WebSocket streaming. Pydantic schemas validate inputs; service modules handle ownership-scoped database operations, auth sessions, and ASR. SQLAlchemy provides request-scoped sessions, and Alembic contains schema migrations.

The REST audio endpoint runs a bounded complete-file inference and persists non-empty results. The WebSocket protocol uses a single authenticated connection and transient memory buffers; it persists a completed transcription when the client sends `stop`. Partial hypotheses are not independently stored. A disconnect discards unsaved session state.

## Persistence and identity

PostgreSQL is the configured production database. A user has many auth sessions and transcriptions. Passwords are stored as Argon2id hashes. Refresh tokens are random values whose SHA-256 digests are stored; access JWTs reference revocable session rows. Every transcript query scopes by the authenticated user.

The tables are `users`, `auth_sessions`, and `transcriptions`. Audio blobs and partial hypotheses are not persisted in the schema. See [database design](database-design.md).

## Inference and audio

One Faster-Whisper model is loaded per FastAPI process at startup. The default profile is `base`, CPU, and `int8`; a semaphore bounds inference. PyAV decodes uploaded/streamed containers into normalized mono audio, and the configured VAD filter is enabled by default.

Live inference re-decodes the growing recording and evaluates an overlapping eight-second tail window at bounded intervals. This produces delayed, revisable drafts and is not token streaming. Pause/stop flushes the current part. Window boundaries may cause repeated or omitted words; long-lived, high-concurrency streams need a more incremental worker design.

## Operational boundaries

- Health and readiness are separate: `/api/health` reports process liveness; `/api/ready` requires an initialized ASR engine and a successful database query.
- Audio size, duration, inference time, and concurrent model calls are bounded by settings.
- CORS and browser-origin checks use explicit allowlists; production cookies must be Secure.
- Auth rate limiting is in-process. Multi-worker/multi-instance production needs a shared limiter.
- Automated tests use SQLite and a fake ASR engine by default. PostgreSQL-specific runtime behavior and real model accuracy require additional verification.

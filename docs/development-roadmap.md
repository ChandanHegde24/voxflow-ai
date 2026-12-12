# VoxFlow AI development roadmap

This roadmap separates current implementation from work that remains. It supersedes the original planning-only roadmap.

## Implemented

- React/TypeScript dashboard, live recorder, history, editor, and settings pages.
- FastAPI liveness/readiness, auth/session routes, uploaded-audio transcription, history CRUD/dashboard, and buffered WebSocket transcription.
- Faster-Whisper CPU inference configuration, bounded audio/inference settings, and optional real-audio evaluation tests.
- SQLAlchemy models and Alembic migrations for users, auth sessions, and transcriptions.
- Dockerfiles, Docker Compose, Nginx API/WebSocket proxy, Render Blueprint, and GitHub Actions for tests and image validation.

## Current verification gaps

1. Provision a real cloud deployment and verify its assigned HTTPS/WSS URLs, browser cookies, health checks, database persistence, and microphone flow.
2. Run the real-model evaluation suite and record supported model/version, runtime conditions, language hints, and results for licensed English/Hindi samples. Add spontaneous Hindi-English code-switch evaluation only when a suitable licensed fixture is available.
3. Add a PostgreSQL-backed integration job for migrations and the API, alongside the existing fast SQLite tests.
4. Push local fixes and require current GitHub Actions checks to pass before sharing a green build status.

## Product and engineering improvements

- Add in-app registration, login, logout, and session refresh UX.
- Improve live transcription incrementality and define recovery behavior for interrupted streams.
- Evaluate Hindi-English output script and code-switch quality; consider optional transliteration or user correction only after a product requirement is established.
- Add a shared rate limiter before scaling across multiple workers or instances.
- Add browser-level tests for microphone permission, secure WebSocket connection, accessibility, and responsive layouts.
- Upgrade GitHub Actions versions when needed to address runner deprecation notices.

## Release gate

Do not describe VoxFlow as a completed public service until the deployed application has passed the live smoke test in [deployment.md](deployment.md), current GitHub Actions checks are green, and known ASR limitations are visible to users.

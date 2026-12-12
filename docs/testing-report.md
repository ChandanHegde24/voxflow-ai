# VoxFlow AI testing report

**Run date:** 2026-12-12  
**Scope:** backend API, database and migrations; frontend behavior; Python and TypeScript static checks.

## Coverage

Coverage is described by exercised behavior below. A coverage percentage was not collected.

| Area | Exercised behavior |
| --- | --- |
| Backend health and persistence | FastAPI health routes, SQLite connection and constraints, Alembic upgrade/downgrade, auth-session schema and index |
| Authentication and authorization | Registration, Argon2 password storage, login/logout, refresh rotation/replay, missing credentials, rate limits, cross-user access isolation |
| Transcriptions | Create/read/update/delete, owner scoping, filtering/search, pagination, dashboard totals, invalid request and unsupported audio handling |
| WebSocket | Authenticated connection, start/stop, audio flush and persistence, pause/resume, malformed controls/codec, disconnect cleanup, unauthenticated denial |
| ASR | Decoder and result-mapping tests, silence/corrupt/empty/oversized audio, language-hint behavior; a real CPU Whisper test using the bundled licensed audio fixtures is available as an opt-in test |
| Frontend rendering and navigation | Dashboard metrics and recent history, primary navigation across overview/live/history |
| Frontend recording | Microphone permission denial, socket connection states, start, pause/resume, stop, partial/final transcript display, save completion, server disconnect failure |
| Frontend history and editing | History load/search/delete, deletion and load API errors, transcript editing/save and load error |
| WebSocket client protocol | Partial/final event parsing, malformed server messages, control and binary audio sends |

## Test results

| Check | Result |
| --- | --- |
| Backend `pytest -q` | **29 passed, 4 skipped** |
| Frontend `npm test` (Vitest) | **14 passed** across 6 files |
| Ruff lint (`ruff check .`) | Passed |
| Ruff format (`ruff format --check .`) | Passed; 55 files checked |
| TypeScript (`npm run typecheck`) | Passed |
| ESLint (`npm run lint`) | Passed |
| Frontend production build (`npm run build`) | Passed |

The four skipped backend cases are the three direct real-model audio checks and the real Whisper-over-WebSocket test. They are marked `asr_slow` and require `RUN_ASR_SAMPLE_TESTS=1`; this run did not download or load model weights. The real end-to-end test is present in `backend/tests/test_websocket_transcription.py` and uses the checked-in evaluation clips. The ordinary route tests substitute a deterministic ASR engine, so the standard suite does not require a GPU or model download.

The backend database checks use isolated SQLite databases. A live PostgreSQL server was not part of this run.

## Bugs discovered and fixes implemented

- A WebSocket disconnect during recording could be reported as `processing`: failure cleanup stopped `MediaRecorder`, whose `onstop` handler then sent the normal stop control and replaced the failure state. Failure cleanup now marks the session terminal before stopping the recorder. A hook test reproduces and guards this behavior.
- Ruff identified unresolved type-only relationship names in SQLAlchemy model annotations. Added `TYPE_CHECKING` imports so static analysis can resolve them without changing runtime relationship loading.
- The history hook's reload callback referenced the whole query object while listing its primitive fields as dependencies. It now destructures and passes those fields, matching its dependency list.
- Existing Python files had Ruff lint/format violations. Imports and formatting were normalized so the configured lint and format checks pass.

## Known limitations

- Real Whisper inference is intentionally opt-in because it can download model weights and has substantially higher runtime than the deterministic tests. It was not executed in this run; language detection and transcript text from a real model remain unverified by this run.
- PostgreSQL-specific connection behavior was not exercised; database integration and migration checks used SQLite.
- Coverage instrumentation was not run, so this report makes no statement about line or branch coverage percentages.
- The test run reports one upstream Starlette/AnyIO deprecation warning from `TestClient`.
- ESLint keeps the standard hooks and dependency checks enabled; React Compiler purity, ref-access, and set-state-in-effect diagnostics are disabled because the existing recorder and async-loading hooks intentionally synchronize browser resources and state through those patterns.

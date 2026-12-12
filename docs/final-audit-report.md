# VoxFlow AI — final technical audit

**Audit date:** 2026-12-12  
**Scope:** Repository implementation, locally executable checks, public GitHub state, and configured cloud URLs.  
**Readiness:** **Not ready for hiring-assignment submission as a live product.** The public repository exists and the core implementation is substantial, but the required public cloud deployment is not live, real-model multilingual streaming has not been verified, and the latest public CI run is red. The local frontend test issue found during this audit is corrected in the working tree; it still needs to reach GitHub and pass CI.

## Executive assessment

VoxFlow has a coherent React/Vite frontend and FastAPI backend, PostgreSQL-oriented persistence and migrations, cookie-based authentication, owner-scoped transcription CRUD, an authenticated WebSocket protocol, and a Faster-Whisper inference adapter. The backend and frontend have useful automated coverage. This is more than a UI mock-up.

Evidence does not support claiming a complete deployed multilingual product yet. The Render blueprint and deployment runbook are configuration, not a deployment: the configured frontend and API health URL returned `404 Not Found` during this audit, and the public README says deployment is still pending. The current live GitHub Actions page shows the latest CI run failed in its frontend test step while the Docker image validation run succeeded. Locally, that failure reproduced as an old navigation test expecting duplicate page headings; its expectations were updated to the single page heading and all frontend tests then passed.

## Assignment requirement checklist

| Requirement | Status | Evidence and gap |
| --- | --- | --- |
| 1. Real-time speech-to-text | **Partially implemented / not fully verified** | Browser microphone streaming uses an authenticated WebSocket with rolling Whisper windows, partial/final events, pause/resume, and persistence. Protocol and hook tests use a fake ASR engine. Real-model WebSocket tests are opt-in and were skipped in the local suite; no deployed session was available to test. |
| 2. Multilingual transcription | **Implemented / partially verified** | Faster-Whisper is multilingual and the service supports automatic language detection plus language hints. No real model evaluation was run as part of this audit, so language accuracy across a representative set is unverified. |
| 3. Hindi-English code-switching | **Partial** | Hindi hints and automatic detection can be used. There is no dedicated Whisper “Hinglish” language token; the code maps `hinglish` to auto-detection. Documentation correctly states that Roman-script Hinglish and switch-boundary labels are not guaranteed. Conversational code-switch quality is not verified. |
| 4. Open-source speech recognition | **Implemented** | The backend has a Faster-Whisper service and an optional `asr` extra; the deployment image/config is designed to include the inference dependencies. The real model was not loaded during the ordinary local test run. |
| 5. PostgreSQL database | **Implemented / partially verified** | SQLAlchemy models and Alembic migrations target PostgreSQL/psycopg; Compose and Render configuration define PostgreSQL. Tests exercised SQLite, not a live PostgreSQL server. |
| 6. Transcription history dashboard | **Implemented and locally verified** | Dashboard totals/recent records, history listing/search, loading/error handling, and editor behavior are implemented. Frontend tests cover dashboard, history, and editor flows. There is no live deployment to verify in-browser. |
| 7. Complete CRUD functionality | **Implemented and locally verified for transcriptions** | Authenticated create, list, read, update, and delete endpoints are present with owner scoping. Backend tests cover CRUD and cross-user isolation. This does not imply account administration or account deletion features. |
| 8. Public GitHub repository | **Met** | The repository page is publicly accessible: [ChandanHegde24/voxflow-ai](https://github.com/ChandanHegde24/voxflow-ai). |
| 9. Public cloud deployment | **Not met** | The configured Render frontend and API health endpoint returned 404 during this audit. The repository README states that provisioning and live checks remain. A Blueprint alone does not satisfy this requirement. |

## Technical review

### Frontend architecture

- React 18, TypeScript, Vite, React Router, and feature-oriented dashboard, live, history, editor, and settings pages are present.
- API access, history/dashboard hooks, WebSocket client, and recorder behavior are separated into feature/service modules rather than being concentrated in one screen.
- Existing test coverage exercises route navigation, dashboard/history/editor behavior, recorder state, and WebSocket protocol parsing.
- The navigation test previously expected two identical page headings. It was updated to expect one accessible page heading, matching the current UI. The current local frontend suite passes after this correction.
- No frontend test currently validates a real browser microphone/WebSocket connection against a deployed API. Mobile and browser/device-specific recording behavior remain deployment/manual verification items.

### Backend architecture and API

- FastAPI routes cover health/readiness, authentication, audio upload, transcription CRUD/dashboard, and WebSocket streaming.
- Pydantic schemas and bounded query/form values validate inputs. Audio upload reads at most the configured byte limit plus one byte before returning a 413; service-level duration and codec/decode checks add further bounds.
- CRUD queries are scoped to the verified account; cross-account record access is hidden as 404.
- REST error mapping and WebSocket protocol errors generally return safe messages without exposing internal traces. Unexpected server errors are logged with context.
- The upload endpoint produces a completed transcript after inference; partial hypotheses are provided through the WebSocket route.

### Database design

- `users` has unique email and Argon2 password digest fields. `auth_sessions` stores a SHA-256 digest of the refresh token rather than the raw token and has revocation/expiry fields.
- A user owns many transcriptions and sessions. Foreign keys cascade on user deletion; transcription indexes support user/date and user/status access. Transcriptions retain source text and optional edited text.
- Alembic migrations are present, and the readiness endpoint checks both ASR initialization and `SELECT 1` against the database.
- The ordinary integration suite uses SQLite. PostgreSQL driver, connection, constraint, and migration behavior still need a disposable PostgreSQL integration run before production confidence.

### WebSocket and audio inference

- The WebSocket verifies the HTTP-only access cookie and checks the browser origin. The protocol validates start/control messages, codec names, message/audio sizes, and recording state. It supports binary and base64 chunks, pause/resume/cancel/stop, error events, partial/final transcript events, and final persistence.
- The ASR service bounds concurrent inference with a semaphore, offloads work from the event loop, handles inference timeouts, normalizes audio through PyAV, and checks empty/silent/oversized audio.
- Streaming re-decodes a growing audio container and uses overlapping rolling windows, so it is near-real-time rather than token-level incremental decoding. Window boundaries can still omit or repeat words; production quality needs measurement with varied microphones, accents, and network conditions.
- Current default limits are 25 MiB and 600 seconds in settings; the Render profile documents tighter production limits. Keep frontend, API, and deployment limits aligned when values change.
- Real-model tests are marked slow/opt-in. They did not run in this audit, so latency, Hindi quality, English quality, code-switch handling, and actual native dependency/model startup are not verified here.

### Authentication and security

- Registration/login use Argon2 password hashing. Access and refresh tokens are HTTP-only cookies; access JWTs are checked against active server-side sessions, refresh tokens rotate, and logout revokes sessions.
- Production settings require secure cookies and reject wildcard CORS origins. Trusted-origin middleware rejects unsafe browser writes and untrusted WebSocket origins. Auth attempts have a per-process rate limit.
- Repository credential scanning found only documented local/CI placeholders in `.env.example` and the Docker validation workflow; no credential-shaped private key or production secret was found in tracked source by that scan. This is a source scan, not a secrets-history audit.
- Rate limiting is process-local. Deployments with multiple workers/instances need a shared limiter or gateway enforcement to maintain a global limit.
- No password reset/email verification flow was found. These are product gaps if account recovery is expected, not proof that the implemented session flows are broken.

### Automated testing and static checks

| Check performed in this audit | Result |
| --- | --- |
| Backend `pytest -q` | **35 passed, 4 skipped**; one upstream Starlette/AnyIO deprecation warning. Skips are opt-in real Whisper inference cases. |
| Frontend `npm test` | Initial run: **13 passed, 1 failed** due to stale duplicate-heading expectations. After updating that assertion: **14 passed across 6 files**. |
| Backend Ruff lint | **Passed** (`ruff check .`). |
| Backend Ruff format | **Passed** (56 files checked). |
| Frontend ESLint | **Passed** (`npm run lint`). |
| Frontend TypeScript | **Passed** (`npm run typecheck`; production build also type-checks). |
| Frontend production build | **Passed** (`npm run build`; Vite emitted the production bundle). |
| Docker Compose config | **Passed** (`docker compose config --quiet`, exit code 0). Docker printed local config-access warnings, but Compose validation completed successfully. |
| Docker image builds | **Not verified locally**. `docker compose build` could not connect to the Docker Desktop Linux engine because its named pipe was unavailable. This is an environment limitation, not a source build failure. |

The checked-in `docs/testing-report.md` describes an earlier local run (29 backend passes and 14 frontend passes). Treat the command results in this audit as the current local evidence; the report above records the more recent backend count and the initial/fixed frontend result.

### GitHub Actions and deployment

- `.github/workflows/ci.yml` runs backend lint/format/tests and frontend lint/typecheck/tests/build. `.github/workflows/docker.yml` validates Compose configuration and builds both images.
- The public Actions page showed the latest main CI run failing in the frontend test step while the backend job passed. The latest Docker Image Validation run showed success. The frontend failure matches the stale heading-count test reproduced locally; the corrected assertion is currently a local change and has not been pushed, so remote CI remains red until the change is committed/pushed and a fresh run passes.
- GitHub Actions also emitted Node.js 20 deprecation warnings for the currently pinned `checkout`, `setup-*`, and `upload-artifact` action versions. Update action versions as a maintenance task.
- `render.yaml` provides static frontend, API Docker service, PostgreSQL, and health-check configuration. `docs/deployment.md` explicitly says the blueprint does not establish a live deployment and lists operator verification steps.
- The configured frontend URL and API `/api/health` URL returned 404 during the live check. `/api/ready` was also inaccessible through the web verifier. No live browser recording, login, PostgreSQL persistence, or cloud health check could be performed.

## Findings by priority

### Critical blockers

1. **No functioning public deployment was verified.** The assignment explicitly requires one; configured service names/URLs are not a substitute. Provision or repair the Render services, then verify the actual assigned domains and health endpoints.
2. **Latest public CI is red.** The local frontend test expectation is corrected, but that fix is not in the public branch yet. Push it and confirm the new CI run passes before presenting the repository as green.
3. **Core model behavior is not validated end to end.** All ordinary ASR route/WebSocket tests use a fake engine, while real model tests are skipped. Run the opt-in real audio tests and verify real Hindi, English, and code-switched microphone recordings after deployment.

### Important verification gaps

- Run migrations and API CRUD against a real disposable PostgreSQL instance, not only SQLite.
- Build backend and frontend Docker images in CI or on a machine with a running Docker engine. Local Compose configuration parsing alone does not verify image builds or container startup.
- Exercise the deployed auth cookies, cross-origin REST calls, WebSocket upgrade, persisted history, and readiness/liveness endpoints using the actual Render domains.
- Record language/model/runtime details and evaluate representative licensed audio; do not treat a single clip as an accuracy guarantee.

### Future improvements

- Add shared rate limiting before scaling API workers/instances.
- Expand model evaluation for noisy speech, accents, short clips, Hindi-English transitions, and script/transliteration expectations; consider a correction/transliteration workflow if Roman-script Hinglish is required.
- Add a PostgreSQL CI service job and a deploy smoke-test job after environment provisioning.
- Upgrade GitHub Actions versions to clear the Node runtime deprecation warnings.
- Add account recovery and email verification if the product is expected to be production-ready for external users.
- Add browser-level responsive/accessibility checks and real microphone permission/connection tests across supported browsers.

## Final readiness assessment

**Not ready to submit as a completed, deployed assignment.** The repository demonstrates strong implemented work and passes the current local backend suite, corrected frontend suite, lint/type checks, frontend production build, and Compose configuration validation. However, the required cloud deployment is not live at the checked URLs, public CI is still red, and real Whisper-based multilingual/code-switch transcription plus PostgreSQL production behavior remain unverified. Resolve those three blockers and capture fresh deployment/CI evidence before describing the assignment as complete.

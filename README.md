# VoxFlow AI

[![CI](https://github.com/ChandanHegde24/voxflow-ai/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ChandanHegde24/voxflow-ai/actions/workflows/ci.yml)
[![Docker Image Validation](https://github.com/ChandanHegde24/voxflow-ai/actions/workflows/docker.yml/badge.svg?branch=main)](https://github.com/ChandanHegde24/voxflow-ai/actions/workflows/docker.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

VoxFlow AI is a web application for microphone-based speech transcription and transcript history. It combines a React interface with a FastAPI service, Faster-Whisper inference, authenticated WebSocket streaming, and PostgreSQL persistence.

**Project status:** the application and local Docker stack are implemented. A Render Blueprint is included, but a public deployment has not been verified. Live transcription uses buffered overlapping audio windows; it is not token-by-token streaming. Hindi-English code-switching is supported only as an evaluation target and its accuracy is not guaranteed. See [limitations](#limitations) and the [final audit](docs/final-audit-report.md).

## Screenshots

These are screenshots of the running application, not mockups. The dashboard captures the real backend error and empty-history states because no API was available when the screenshots were taken. There are no fabricated transcription records in the images.

| Dashboard - dark | Dashboard - light |
| --- | --- |
| ![VoxFlow dashboard in dark theme](screenshots/dashboard-dark.png) | ![VoxFlow dashboard in light theme](screenshots/dashboard-light.png) |

![VoxFlow live transcription page in its ready state](screenshots/live-transcription.png)

See the [screenshots directory](screenshots/) and the [UI review](docs/ui-review.md).

## What is implemented

- Browser microphone capture with start, pause, resume, finish, and cancel controls.
- Buffered WebSocket transcription with provisional and finalized text events.
- Audio-file transcription through Faster-Whisper, with language detection or a language hint.
- Authenticated transcription create, list, read, update, and delete API operations.
- Dashboard aggregates, history search/filter/pagination, and transcript editing.
- PostgreSQL schema and Alembic migrations; SQLite is used for fast automated tests.
- HTTP-only session cookies, Argon2 password hashes, refresh-token rotation, and ownership checks.

The frontend does **not** currently include sign-up or sign-in screens. For a local demo, create a browser session from the backend Swagger UI (`/docs`) using the register or login endpoint, then open the frontend in the same browser. The frontend and API must use the same host name (for example, `localhost`) so the browser can send the session cookies.

## Architecture

```mermaid
flowchart LR
  subgraph Browser[Browser]
    UI[React + TypeScript UI]
    Mic[MediaRecorder microphone]
    UI --> Mic
  end

  subgraph App[FastAPI application]
    Auth[Cookie authentication]
    REST[REST API: dashboard, history, editor]
    WS[WebSocket: buffered audio stream]
    ASR[Faster-Whisper service]
    Audio[PyAV audio decode + VAD]
    WS --> ASR
    REST --> ASR
    ASR --> Audio
  end

  DB[(PostgreSQL)]
  UI -->|HTTPS REST| REST
  Mic -->|WSS audio chunks| WS
  REST --> DB
  Auth --> DB
  WS -->|persist completed transcript| DB
```

In local Docker Compose, Nginx serves the frontend and proxies `/api/` and `/ws/` to FastAPI. In Vite development, the browser calls the API and WebSocket URLs from `frontend/.env.local`. The backend loads one Faster-Whisper model for the process lifetime and limits concurrent inference.

More detail: [architecture](docs/architecture.md), [database design](docs/database-design.md), [API and WebSocket protocol](docs/api-specification.md), and [ASR configuration](docs/asr.md).

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, React Router, Axios, Tailwind CSS, Lucide React |
| Backend | Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy 2, Alembic |
| Speech recognition | Faster-Whisper / CTranslate2, PyAV, FFmpeg libraries, Silero VAD |
| Database | PostgreSQL 16, psycopg 3 |
| Containers and hosting configuration | Docker, Docker Compose, Nginx, Render Blueprint |
| Quality | pytest, Vitest, Testing Library, Ruff, ESLint, TypeScript, GitHub Actions |

Python dependencies are declared in [`backend/pyproject.toml`](backend/pyproject.toml); there is no root `requirements.txt`. Frontend dependencies and scripts are in [`frontend/package.json`](frontend/package.json) and the committed npm lockfile.

## Requirements

- Python 3.12
- Node.js 22 (or a compatible recent Node.js LTS) and npm
- PostgreSQL 16, either installed locally or started with Docker Compose
- FFmpeg is installed in the backend container. Local audio decoding uses PyAV wheels; install FFmpeg separately only if your local environment requires it.
- A browser with microphone permission and a supported `MediaRecorder` audio format for live transcription
- Network access on first model startup to download Faster-Whisper weights

## Quick start with Docker Compose

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
notepad .env
```

Change `POSTGRES_PASSWORD` and `AUTH_JWT_SECRET` in `.env` to private local values before starting the stack. Keep `.env` out of Git. The example defaults are for local development only.

Then build and start the application:

```powershell
docker compose up --build -d
docker compose ps
docker compose logs -f backend
```

Open <http://localhost:8080>. The backend downloads the configured model on first start; wait for its health check to become ready. Compose starts PostgreSQL, the API, and the Nginx-served frontend. Stop the services with `docker compose down`; this preserves named volumes. `docker compose down -v` also deletes the local database and model caches.

## Windows development setup

### 1. Configure local environment and PostgreSQL

From the repository root:

```powershell
Copy-Item .env.example .env
Copy-Item frontend\.env.example frontend\.env.local
notepad .env
```

Set a private local `POSTGRES_PASSWORD` and `AUTH_JWT_SECRET`. Keep `DATABASE_URL`'s password in sync with `POSTGRES_PASSWORD`. The default CORS list already includes `http://localhost:5173` for Vite and `http://localhost:8080` for the Compose frontend.

If using Docker for PostgreSQL, start only that service:

```powershell
docker compose up -d postgres
docker compose ps postgres
```

### 2. Install and run the backend

From the repository root:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -e ".\backend[dev,lint,asr,postgres]"
python -m alembic -c backend\alembic.ini upgrade head
python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

On the first backend start, Faster-Whisper downloads model weights unless they are already cached. API docs are at <http://localhost:8000/docs>; liveness is at <http://localhost:8000/api/health>; readiness (database and initialized model) is at <http://localhost:8000/api/ready>.

To create a browser session locally, open Swagger UI in the browser, call `POST /api/v1/auth/register` with an email and a 12-128 character password, and then open the Vite app in that same browser. The backend sets HTTP-only cookies on `localhost`; the frontend has no sign-in form yet.

### 3. Install and run the frontend

In a second PowerShell terminal from the repository root:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open the URL printed by Vite, normally <http://localhost:5173>. `frontend/.env.local` configures the REST API and WebSocket endpoints. Vite reads `VITE_*` values at startup, so restart the dev server after changing them.

## PostgreSQL configuration

The root [`.env.example`](.env.example) is consumed by Docker Compose and backend settings. Its database defaults are:

```dotenv
POSTGRES_DB=voxflow
POSTGRES_USER=voxflow
POSTGRES_PASSWORD=change-me-local
DATABASE_URL=postgresql+psycopg://voxflow:change-me-local@localhost:5432/voxflow
```

Use the same local password in `POSTGRES_PASSWORD` and `DATABASE_URL`. Compose provides PostgreSQL 16 with a health check and named data volume. The backend applies Alembic migrations when the Compose container starts. For separate development setup, apply them with:

```powershell
python -m alembic -c backend\alembic.ini upgrade head
```

The user, session, and transcription tables are documented in [database design](docs/database-design.md). The automated suite uses SQLite; validate production changes against PostgreSQL as well.

## Faster-Whisper configuration

The relevant backend environment variables are:

| Variable | Default | Meaning |
| --- | --- | --- |
| `MODEL_SIZE` | `base` | `tiny`, `base`, `small`, `medium`, `large-v3`, or `large-v3-turbo` |
| `DEVICE` | `cpu` | `cpu` or `cuda` |
| `COMPUTE_TYPE` | `int8` | CTranslate2 compute type compatible with the selected device |
| `ASR_CONCURRENCY` | `1` | Maximum concurrent inference operations per process |
| `AUDIO_MAX_FILE_BYTES` | `26214400` | Maximum uploaded/streamed audio bytes (25 MiB) |
| `AUDIO_MAX_DURATION_SECONDS` | `600` | Maximum decoded duration in seconds |
| `AUDIO_VAD_FILTER` | `true` | Enable Faster-Whisper's Silero VAD filter |

The model is initialized during FastAPI startup and may download from Hugging Face on first run. Larger models need more RAM and can take longer. GPU mode requires a compatible CTranslate2/CUDA environment; it is not enabled automatically. Language hints use Whisper language codes; `auto` enables detection and `hinglish` maps to auto because Whisper has no Hinglish language token. See [ASR limits and evaluation](docs/asr.md).

## API endpoints

Protected routes use the HTTP-only `voxflow_access` cookie. The full request/response notes and WebSocket message shapes are in the [API specification](docs/api-specification.md).

| Method | Path | Purpose | Authentication |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Liveness | No |
| `GET` | `/api/ready` | Readiness: model initialized and database reachable | No |
| `POST` | `/api/v1/auth/register` | Create account and session | No |
| `POST` | `/api/v1/auth/login` | Start session | No |
| `POST` | `/api/v1/auth/refresh` | Rotate refresh session | Refresh cookie |
| `POST` | `/api/v1/auth/logout` | Revoke active session | Yes |
| `POST` | `/api/v1/transcriptions/audio` | Multipart audio transcription and persistence | Yes |
| `POST` | `/api/v1/transcriptions` | Save completed transcript | Yes |
| `GET` | `/api/v1/transcriptions` | Search/filter/paginate history | Yes |
| `GET` | `/api/v1/transcriptions/dashboard` | Owner-scoped dashboard aggregates | Yes |
| `GET` | `/api/v1/transcriptions/{id}` | Read transcript | Yes |
| `PUT` | `/api/v1/transcriptions/{id}` | Update title or edited transcript text | Yes |
| `DELETE` | `/api/v1/transcriptions/{id}` | Delete transcript | Yes |
| `WS` | `/ws/transcribe` | Buffered live microphone session | Yes |

The health endpoints are also mounted at `/api/v1/health` and `/api/v1/ready`. The OpenAPI document is available at `/openapi.json`.

## WebSocket protocol

Connect to `ws://localhost:8000/ws/transcribe` locally (use `wss://` in production). The browser sends the access cookie during the WebSocket handshake. Send a JSON start message before audio:

```json
{"type":"start","codec":"audio/webm;codecs=opus","language_hint":"auto","title":"Meeting notes"}
```

After `session_started`, send ordered binary chunks from the same continuous `MediaRecorder` container. Base64 JSON chunks are also accepted as `{"type":"audio_chunk","data":"..."}`. Control messages are `pause`, `resume`, `stop`, and `cancel`. The server emits `partial_transcript`, `final_segment`, `session_completed`, or `error` events. `stop` flushes and saves non-empty final text; `cancel` discards the session. Full examples, limits, and the rolling-window behavior are documented in the [WebSocket protocol section](docs/api-specification.md#websocket-protocol).

## Automated checks

From the repository root in PowerShell:

```powershell
# Backend tests
python -m pytest backend/tests

# Backend lint and formatting (install backend lint extra first)
python -m ruff check backend
python -m ruff format --check backend

# Frontend tests, lint, types, and production build
Push-Location frontend
npm ci
npm test
npm run lint
npm run typecheck
npm run build
Pop-Location

# Validate Compose configuration; requires Docker CLI
docker compose config --quiet
```

Real-model evaluation is opt-in because it may download model weights and takes longer:

```powershell
$env:RUN_ASR_SAMPLE_TESTS = "1"
python -m pytest backend/tests/test_asr_samples.py backend/tests/test_websocket_transcription.py -m asr_slow -s
Remove-Item Env:\RUN_ASR_SAMPLE_TESTS
```

The committed audio fixtures are documented in [`backend/tests/assets/README.md`](backend/tests/assets/README.md). Routine unit/API tests use a fake ASR engine and do not measure model accuracy.

## Deployment

[`render.yaml`](render.yaml) defines a Render static site, a Docker API service, managed PostgreSQL, migrations, and a readiness check. To deploy, connect the public repository to Render as a Blueprint, provide the exact frontend/API origins for `CORS_ORIGINS`, `VITE_API_BASE_URL`, and `VITE_TRANSCRIPTION_WS_URL`, and let Render generate `AUTH_JWT_SECRET` and inject `DATABASE_URL`. The frontend values are build-time settings; redeploy the static site after changing them.

The blueprint is deployment configuration, not evidence of a running service. **No public deployment is currently claimed.** Follow the [deployment runbook](docs/deployment.md) and verify the actual URLs, database readiness, account cookies, CRUD, and WSS recording before sharing a deployment link.

## Limitations

- Live transcription is a buffered approximation: audio is re-decoded in overlapping windows, so drafts arrive after a delay and may change. Word repeats/omissions can occur around window boundaries.
- Whisper selects a dominant language for a window/session. It does not provide reliable language labels for each code-switch.
- Hindi-English code-switch quality is not guaranteed. Hindi output may use Devanagari; Roman-script Hinglish is not guaranteed, and a forced English hint may translate Hindi speech.
- Real-model tests are opt-in. Ordinary test suites use a fake ASR engine; PostgreSQL behavior also needs a separate PostgreSQL-backed run.
- The frontend currently has no sign-in/sign-up screen. Auth routes exist in the backend, and a browser session must already exist for dashboard/history/recording requests.
- The deployment URLs in the runbook have not been verified as live.

## Roadmap

See [development roadmap](docs/development-roadmap.md). Current priorities are to deploy and smoke-test the configured environment, add an in-app account flow, run PostgreSQL-backed CI, measure real multilingual model behavior, and improve code-switch evaluation.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local checks, pull request guidance, privacy rules for audio fixtures, and contribution expectations.

## License and third-party materials

Original VoxFlow source code is licensed under the [MIT License](LICENSE). The license applies to project-authored code; third-party dependencies, model weights, audio fixtures, and other assets retain their own terms. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) before redistributing a built image or evaluation asset. The MIT license was selected after reviewing the direct stack; Psycopg is LGPL-3.0 and remains separately licensed. This is not a complete transitive dependency or container-image license inventory.

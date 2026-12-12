# VoxFlow AI

[![CI](https://github.com/ChandanHegde24/voxflow-ai/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ChandanHegde24/voxflow-ai/actions/workflows/ci.yml)
[![Docker Image Validation](https://github.com/ChandanHegde24/voxflow-ai/actions/workflows/docker.yml/badge.svg?branch=main)](https://github.com/ChandanHegde24/voxflow-ai/actions/workflows/docker.yml)

VoxFlow AI is a multilingual speech-to-text and transcription management platform focused on Hindi, English, and Hindi-English code-switching (Hinglish). It includes Faster-Whisper upload inference, buffered WebSocket microphone transcription, and database-backed history APIs.

> **Project status:** The backend and browser support uploaded and buffered live audio transcription, transcription history CRUD, and database-backed account authentication. The Render Blueprint and deployment runbook prepare this stack for hosted deployment; no live deployment is implied.

## Planned technology stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Axios, Lucide React
- **Backend:** Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy
- **AI:** Faster-Whisper multilingual model with PyAV/FFmpeg decoding and built-in Silero VAD
- **Database:** PostgreSQL with Alembic migrations
- **DevOps:** Docker Compose for local containers and Render Blueprints for hosted deployment

See [architecture](docs/architecture.md), [database design](docs/database-design.md), [API specification](docs/api-specification.md), and [development roadmap](docs/development-roadmap.md) for proposed designs.

## UI screenshots and review

The screenshots below are from the running frontend and use only the app's real loading, error, and empty states. No sample transcription data was added.

| Dashboard · dark | Dashboard · light |
| --- | --- |
| ![VoxFlow dashboard in dark theme](screenshots/dashboard-dark.png) | ![VoxFlow dashboard in light theme](screenshots/dashboard-light.png) |

| Live transcription |
| --- |
| ![VoxFlow live transcription workspace](screenshots/live-transcription.png) |

See the [UI review report](docs/ui-review.md) for improvements and remaining issues.

## Repository layout

```text
backend/       FastAPI app and Python dependency configuration
database/      Reserved for database documentation and migrations
docs/          Architecture, schema, API, and roadmap
frontend/      Vite React TypeScript application
screenshots/   Reserved for screenshots of real implemented UI
.github/       GitHub Actions CI and Docker image validation workflows
docker-compose.yml  Local application stack
render.yaml    Render production services and managed database
```

See [Render deployment](docs/deployment.md) for the Render static frontend, inference backend, managed PostgreSQL, environment setup, cache behavior, migrations, backups, and post-deployment checks. [Local Docker deployment](docs/deployment.md#local-docker-compose) covers the Compose stack.

## Prerequisites

- Python 3.12
- Node.js 20 LTS or newer and npm
- Docker Desktop (optional, for local PostgreSQL)

## Setup on Windows PowerShell

Run these commands from the repository root.

### 1. Configure environment

```powershell
Copy-Item .env.example .env
Copy-Item frontend\.env.example frontend\.env.local
```

The API process can start without PostgreSQL because the current health route is process liveness only and the database connection is lazy. Database-backed features will require PostgreSQL.

Generate a unique signing secret before using registration or login; never commit `.env`:

```powershell
$secretBytes = [byte[]]::new(48)
[System.Security.Cryptography.RandomNumberGenerator]::Fill($secretBytes)
$authSecret = [Convert]::ToBase64String($secretBytes)
(Get-Content .env) -replace '^AUTH_JWT_SECRET=.*$', "AUTH_JWT_SECRET=$authSecret" | Set-Content .env
```

### 2. Install backend dependencies and start FastAPI

```powershell
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -e ".\backend[dev,asr,postgres]"
python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

The first startup downloads Whisper base model weights unless they are already cached. The default is CPU inference using int8 quantization. GPU use requires CUDA-compatible CTranslate2 and `DEVICE=cuda`; set `COMPUTE_TYPE=float16` or another supported GPU type.

Check liveness at <http://127.0.0.1:8000/api/health> (also available under `/api/v1/health`) and API docs at <http://127.0.0.1:8000/docs>.

Run backend tests from the repository root with `python -m pytest backend/tests`. See [ASR setup, limits, and evaluation](docs/asr.md) for audio upload details and model limitations.

### 3. Install frontend dependencies and start Vite

In a second PowerShell terminal:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open the URL printed by Vite (usually <http://localhost:5173>). The page records through the browser microphone, streams MediaRecorder chunks over `/ws/transcribe`, supports pause/resume, and displays draft and finalized text. WebSocket authentication depends on a same-site session cookie and upstream auth middleware; no demo identity is fabricated.

### 4. Start local PostgreSQL (optional at this stage)

From the repository root, with Docker Desktop running:

```powershell
docker compose up -d postgres
```

The Compose password comes from `.env`; use only local-development values. Alembic migrations and database initialization instructions are documented in [database/README.md](database/README.md).

## Configuration

Copy `.env.example` to `.env` and adjust values for local development. Backend settings are read through Pydantic Settings. The frontend reads `VITE_API_BASE_URL` and `VITE_TRANSCRIPTION_WS_URL` from `frontend/.env.local`.

## Current backend endpoints

- `GET /` returns service identity.
- `GET /api/health` reports process liveness.
- `POST /api/v1/transcriptions/audio` accepts an audio file, returns text and timestamps, and persists non-empty results.
- `POST /api/v1/auth/register`, `/login`, `/refresh`, and `/logout` manage authenticated sessions.
- `WS /ws/transcribe` accepts authenticated browser audio chunks and emits partial/final events; stop flushes and persists the completed transcript.
- `GET`, `POST`, `PUT`, and `DELETE /api/v1/transcriptions` manage completed transcription history.

The auth endpoints issue HTTP-only, SameSite cookies. Access tokens are short-lived and backed by revocable database sessions; refresh tokens are opaque, stored as SHA-256 digests, and rotate on every refresh. Use HTTPS and set `AUTH_COOKIE_SECURE=true` outside local development. The frontend must send credentials with requests; browser WebSockets use the same-site access cookie. `CORS_ORIGINS` must contain explicit trusted origins and cannot be `*`. Authentication routes are rate limited per process and client IP; deploy behind an IP-aware gateway or shared limiter when running multiple workers. See the [WebSocket protocol and streaming trade-offs](docs/api-specification.md#websocket-protocol-implemented).

Apply the auth-session migration after starting PostgreSQL:

```powershell
python -m alembic -c backend\alembic.ini upgrade head
```

Registration requires a 12–128 character password; passwords are stored as Argon2id hashes. Failed logins return the same generic response for unknown accounts and incorrect passwords. Transcription endpoints derive ownership exclusively from the verified session and return 404 for another user's record.

## Development status and next steps

The remaining deployment work is to provision the Render Blueprint, configure the generated service URLs, and complete the live browser and Hindi/English transcription checks in the deployment runbook. Refer to the roadmap for other product phase exit criteria. No live deployment is implied by the configuration in this repository.

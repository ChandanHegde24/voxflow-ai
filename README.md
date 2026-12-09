# VoxFlow AI

VoxFlow AI is a multilingual speech-to-text and transcription management platform focused on Hindi, English, and Hindi-English code-switching (Hinglish). The backend includes Faster-Whisper upload inference and database-backed transcription history APIs.

> **Project status:** The backend supports uploaded audio inference and transcription history CRUD. Real-time browser audio capture, authentication-provider integration, and cloud deployment remain future work. The history API fails closed until trusted auth middleware provides a verified user identity.

## Planned technology stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Axios, Lucide React
- **Backend:** Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy
- **AI:** Faster-Whisper multilingual model with PyAV/FFmpeg decoding and built-in Silero VAD
- **Database:** PostgreSQL with Alembic migrations
- **DevOps:** Docker Compose, GitHub Actions, public cloud deployment (planned)

See [architecture](docs/architecture.md), [database design](docs/database-design.md), [API specification](docs/api-specification.md), and [development roadmap](docs/development-roadmap.md) for proposed designs.

## Repository layout

```text
backend/       FastAPI app and Python dependency configuration
database/      Reserved for database documentation and migrations
docs/          Architecture, schema, API, and roadmap
frontend/      Vite React TypeScript application
screenshots/   Reserved for screenshots of real implemented UI
.github/       GitHub configuration and future workflows
docker-compose.yml  Local PostgreSQL service
```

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

Open the URL printed by Vite (usually <http://localhost:5173>). The current page is a project status shell; browser recording and history UI are not implemented yet.

### 4. Start local PostgreSQL (optional at this stage)

From the repository root, with Docker Desktop running:

```powershell
docker compose up -d postgres
```

The Compose password comes from `.env`; use only local-development values. Alembic migrations and database initialization instructions are documented in [database/README.md](database/README.md).

## Configuration

Copy `.env.example` to `.env` and adjust values for local development. Backend settings are read through Pydantic Settings. The frontend reads `VITE_API_BASE_URL` from `frontend/.env.local`; its sample points to `http://localhost:8000/api/v1`.

## Current backend endpoints

- `GET /` returns service identity.
- `GET /api/health` reports process liveness.
- `POST /api/v1/transcriptions/audio` accepts an audio file, returns text and timestamps, and persists non-empty results.
- `GET`, `POST`, `PUT`, and `DELETE /api/v1/transcriptions` manage completed transcription history.

Transcription endpoints require an upstream authentication layer to set the verified principal on request state. WebSocket streaming is not implemented.

## Development status and next steps

The recommended order is backend/database/auth foundation, inference and WebSocket protocol, frontend recording/history flows, test and Docker hardening, then GitHub CI and cloud deployment. Refer to the roadmap for phase exit criteria. No source code is committed automatically by this setup.

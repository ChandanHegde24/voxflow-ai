# VoxFlow AI

VoxFlow AI is a planned real-time multilingual speech-to-text and transcription management platform, with a focus on Hindi, English, and Hindi-English code-switching (Hinglish). The intended speech recognition engine is self-hosted Faster-Whisper, with CPU inference supported for development.

> **Project status:** This repository currently contains an initial structure and service foundations only. Audio capture, model inference, authentication, transcript CRUD, database migrations, and cloud deployment are not implemented. The frontend explicitly reports this status rather than simulating those features.

## Planned technology stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Axios, Lucide React
- **Backend:** Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy
- **AI:** Faster-Whisper multilingual model; optional Silero VAD
- **Database:** PostgreSQL with Alembic migrations (not initialized yet)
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
python -m pip install -e ".\backend[dev]"
python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

Start the API without a running database for liveness checks; the database engine is initialized only when a database operation is requested. For PostgreSQL connections on Windows, install the binary driver extra with `python -m pip install -e ".\backend[dev,postgres]"`.

Check liveness at <http://127.0.0.1:8000/api/health> (also available under `/api/v1/health`) and API docs at <http://127.0.0.1:8000/docs>.

Run backend tests from the repository root with `python -m pytest backend/tests`.

### 3. Install frontend dependencies and start Vite

In a second PowerShell terminal:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open the URL printed by Vite (usually <http://localhost:5173>). The current page is a project status shell, not a transcription UI.

### 4. Start local PostgreSQL (optional at this stage)

From the repository root, with Docker Desktop running:

```powershell
docker compose up -d postgres
```

The Compose password comes from `.env`; use only local-development values. Alembic migrations and database initialization instructions are documented in [database/README.md](database/README.md).

## Configuration

Copy `.env.example` to `.env` and adjust values for local development. Backend settings are read through Pydantic Settings. The frontend reads `VITE_API_BASE_URL` from `frontend/.env.local`; its sample points to `http://localhost:8000/api/v1`.

## Current runnable endpoints

- `GET /` returns service identity.
- `GET /api/v1/health/live` reports that the API process responds. It does not verify database or model readiness.

No REST transcription endpoints or WebSocket streaming implementation exists yet.

## Development status and next steps

The recommended order is backend/database/auth foundation, inference and WebSocket protocol, frontend recording/history flows, test and Docker hardening, then GitHub CI and cloud deployment. Refer to the roadmap for phase exit criteria. No source code is committed automatically by this setup.

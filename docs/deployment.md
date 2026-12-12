# Docker deployment

VoxFlow AI runs as three Compose services: a static React/Nginx frontend, a FastAPI backend, and PostgreSQL. Only the frontend publishes a host port. Nginx proxies same-origin `/api/` requests and `/ws/` upgrades to FastAPI, so the production bundle uses the page origin for both HTTP and secure WebSocket connections. PostgreSQL and the backend are reachable only on Compose's private network.

## Prepare the environment

Install Docker Engine with the Compose plugin (or Docker Desktop), then create a local environment file:

```sh
cp .env.example .env
```

Before deployment, replace the local values with unique secrets. Use URL-safe characters for `POSTGRES_PASSWORD`, since Compose uses it in `DATABASE_URL` as well as PostgreSQL initialization. Generate a signing key and database password, for example:

```sh
openssl rand -base64 48 | tr '+/' '-_' | tr -d '='
```

Set these values in `.env`:

```dotenv
APP_ENV=production
AUTH_JWT_SECRET=<unique-random-signing-key-at-least-32-characters>
AUTH_COOKIE_SECURE=true
POSTGRES_PASSWORD=<unique-url-safe-database-password>
CORS_ORIGINS=https://voxflow.example.com
FRONTEND_PORT=8080
```

Set `CORS_ORIGINS` to the exact browser origin used by your users. Terminate TLS at a trusted external reverse proxy or load balancer and forward the original `X-Forwarded-Proto` header. Secure auth cookies require HTTPS. For local HTTP-only smoke checks, use `APP_ENV=development`, `AUTH_COOKIE_SECURE=false`, and include `http://localhost:8080` in `CORS_ORIGINS`.

## Build and start

From the repository root:

```sh
docker compose build
docker compose up -d
docker compose ps
docker compose logs
```

The backend waits for PostgreSQL's `pg_isready` health check, applies all Alembic migrations, and then starts Uvicorn. The frontend waits for backend health. The API health endpoint is `http://localhost:8080/api/health`; the UI is `http://localhost:8080/` for local use. Backend and PostgreSQL ports are not published on the host.

The backend uses one Uvicorn worker by default so each container loads one Whisper model. Set `WEB_CONCURRENCY` only when you have accounted for the model's memory use per worker. `MODEL_SIZE`, `DEVICE`, `COMPUTE_TYPE`, `ASR_CONCURRENCY`, and audio limits can be configured in `.env`. The supplied image defaults to CPU inference and includes FFmpeg decoding dependencies.

## Persistent data

Compose creates named volumes for PostgreSQL (`postgres_data`), Hugging Face model weights (`whisper_cache`), and the Torch cache (`torch_cache`). Whisper downloads weights on the first start; later restarts reuse the cache. Back up the database volume or use `pg_dump` as part of the deployment's backup plan. `docker compose down` keeps named volumes; `docker compose down -v` deletes them and their data.

## Smoke checks

Check that all three services are running and healthy:

```sh
docker compose ps
curl --fail http://localhost:8080/
curl --fail http://localhost:8080/api/health
docker compose exec postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

On PowerShell, replace `curl` with `Invoke-WebRequest` if `curl` is aliased, and use `docker compose exec postgres pg_isready -U voxflow -d voxflow` for the default local database names.

The backend runs migrations before becoming healthy, which verifies a live database connection. To verify a saved transcription end to end on a local development setup, register and create a record through the same-origin API:

```sh
curl -c /tmp/voxflow-cookies -H 'Content-Type: application/json' \
  -d '{"email":"smoke@example.com","password":"a-long-local-smoke-password"}' \
  http://localhost:8080/api/v1/auth/register

curl -b /tmp/voxflow-cookies -H 'Content-Type: application/json' \
  -d '{"original_text":"Container persistence smoke test","language":"en","duration":2}' \
  http://localhost:8080/api/v1/transcriptions
```

Record the returned transcription `id`, restart PostgreSQL and the backend, wait for both services to become healthy, then fetch the record again:

```sh
docker compose restart postgres
docker compose ps
docker compose restart backend
docker compose ps
curl -b /tmp/voxflow-cookies http://localhost:8080/api/v1/transcriptions/<TRANSCRIPTION_ID>
```

The bundled browser UI exercises the microphone WebSocket at `/ws/transcribe`; allow microphone access on a secure origin (or localhost) and start a recording to verify the upgrade, streaming, and final save flow. The Nginx proxy forwards WebSocket upgrade headers and keeps long-lived connections open. For a direct authenticated protocol check, use the browser's Network panel and confirm the `/ws/transcribe` request returns status `101`.

View startup, migration, inference, and proxy logs with:

```sh
docker compose logs
docker compose logs --follow backend frontend postgres
```

## Operations and security notes

- Keep `.env` out of source control. The Docker build contexts exclude `.env` and environment-specific files. For managed production, inject credentials from the platform's secret store instead of committing them to a deployment repository.
- PostgreSQL has no `ports` mapping and is not directly exposed outside the Compose network. The backend likewise has no host port mapping.
- The backend and frontend run as non-root users, use read-only root filesystems, and enable `no-new-privileges`. Writable runtime paths are temporary filesystems or named model/database volumes.
- Restrict host firewall access to the frontend port, and put it behind TLS in production. If deploying at a non-root URL path, configure the external proxy to preserve `/api/` and `/ws/` at the origin or adapt both the frontend and proxy configuration.
- Do not use `docker compose down -v` for routine releases. It removes persisted database and model data.

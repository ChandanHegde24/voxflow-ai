# Deploy VoxFlow AI to Render

This runbook deploys a React static site, a dedicated CPU-backed FastAPI service, and managed PostgreSQL using the repository's [Render Blueprint](../render.yaml). The API keeps transcription and authentication on the same API origin; the browser calls it over HTTPS and uses WSS for microphone streams.

## Architecture and resource sizing

| Component | Render service | Initial production size | Notes |
| --- | --- | --- | --- |
| Frontend | Static site | Static/CDN hosting | Built with Vite; build-time API and WebSocket origins are configured in Render. |
| API and inference | Docker web service | `2c-8g` (2 CPU, 8 GB RAM) | One Uvicorn worker and one ASR slot; dedicated CPU instance, always on. |
| PostgreSQL | Managed Render Postgres | `0.5c-1g` (0.5 CPU, 1 GB RAM), 5 GB disk | Private connection string is injected by the Blueprint. Paid plan enables PITR. |
| Whisper cache | Persistent disk | 5 GB at `/var/cache` | Keeps downloaded weights through service restarts and deploys. A disk-backed service runs one instance and has deploy downtime instead of zero-downtime replacement. |

The Blueprint deliberately avoids Render's free compute plans for inference. The base Faster-Whisper model is about 145 MB on disk; the small model is about 466 MB, medium about 1.5 GB, and large-v3 about 3 GB. Runtime RAM is higher than weight size because the decoder, audio buffers, Python, and native libraries also consume memory. The recommended `2c-8g` tier is a starting point for base/small CPU inference with one concurrent model call, not a latency guarantee. Benchmark representative English and Hindi audio before increasing model size or concurrency. Faster-Whisper's published CPU measurements show multi-GB RAM use for the small model on a workstation, so 512 MB free instances are unsuitable. [Model file size](https://huggingface.co/Systran/faster-whisper-base/tree/main), [Faster-Whisper benchmark](https://github.com/SYSTRAN/faster-whisper#benchmark).

At current published Render rates, the API `2c-8g` service is $135/month, the `0.5c-1g` database is $19/month, 5 GB of model-cache disk is about $1.25/month, and the database's 5 GB storage allocation adds about $1.20/month above its included 1 GB. That is roughly **$156.45/month** before workspace fees, usage, bandwidth, taxes, and other database storage. Static hosting has no compute charge. Confirm current [Render pricing](https://render.com/pricing) before provisioning. This design uses CPU; it does not assume a GPU is available.

## Deploy from the Blueprint

1. Push the reviewed deployment commit to `main`. Confirm the GitHub CI and Docker image validation checks pass. In Render, connect the GitHub repository and grant access to this repo.
2. In the Render Dashboard, select **New → Blueprint**, choose this repository and the `main` branch, then review `render.yaml`. The API and database use Oregon to share a private region; the static site is served globally by Render's CDN.
3. During initial Blueprint setup, provide the three `sync: false` values when prompted:

   ```text
   CORS_ORIGINS=https://voxflow-web.onrender.com
   VITE_API_BASE_URL=https://voxflow-api.onrender.com/api/v1
   VITE_TRANSCRIPTION_WS_URL=wss://voxflow-api.onrender.com/ws/transcribe
   ```

   The service names in the Blueprint are `voxflow-web` and `voxflow-api`; confirm their assigned public URLs in Render before entering these values. If Render assigns different hostnames or you attach custom domains, use the actual URLs instead. CORS must be the frontend origin only: scheme and host, with no path or trailing slash. The Vite values include the API path and WebSocket path.
4. Review the generated `AUTH_JWT_SECRET` and managed `DATABASE_URL` entries. Render generates the signing secret and supplies the database's private connection string; do not replace them with local `.env` values or paste credentials into source control.
5. Provision the Blueprint. Wait for the database, backend pre-deploy migration, model initialization, readiness check, and static-site build to complete. Render's custom health path is `/api/ready`; it returns healthy only after the ASR model is initialized and `SELECT 1` succeeds against PostgreSQL.
6. If you change frontend/API domains later, update `CORS_ORIGINS`, `VITE_API_BASE_URL`, and `VITE_TRANSCRIPTION_WS_URL` in the Render Dashboard. Static-site variables are baked into the Vite bundle, so trigger a new static-site deploy after changing them.
7. Keep the API and database in the same Render region. The API uses the internal database URL. Database URLs from Render are normalized to SQLAlchemy's installed `psycopg` v3 driver at settings load.

Blueprint synchronization creates services but does not publish a successful-deployment claim. Verify the actual URLs and deployment state in Render before sharing them.

### Required production settings

The Blueprint sets the production values below. Secrets and host-specific values are managed in Render, not committed:

| Variable | Production value/source | Purpose |
| --- | --- | --- |
| `APP_ENV` | `production` | Enables production security validation. |
| `AUTH_JWT_SECRET` | Render-generated 256-bit value | Signs access tokens. Rotate only with a planned session invalidation. |
| `AUTH_COOKIE_SECURE` | `true` | Restricts auth cookies to HTTPS. |
| `DATABASE_URL` | Render Postgres `connectionString` reference | Private managed database connection. |
| `CORS_ORIGINS` | Exact HTTPS static-site/custom origin | Allows credentialed API and WebSocket handshakes from the browser. |
| `VITE_API_BASE_URL` | `https://<api-host>/api/v1` | Public API origin embedded in the frontend build. |
| `VITE_TRANSCRIPTION_WS_URL` | `wss://<api-host>/ws/transcribe` | Secure live audio WebSocket endpoint. |
| `MODEL_SIZE`, `DEVICE`, `COMPUTE_TYPE` | `base`, `cpu`, `int8` | Moderate CPU inference profile. |
| `ASR_CONCURRENCY` | `1` | Keeps one in-process inference active at a time. |
| `ASR_MODEL_INIT_TIMEOUT_SECONDS` | `840` | Bounds cold model initialization below Render's 15-minute start-command timeout. |
| `ASR_INFERENCE_TIMEOUT_SECONDS` | `180` | Bounds each inference/capacity wait; timed-out native work retains its capacity slot until it actually finishes. |
| `AUDIO_MAX_FILE_BYTES` | `26214400` | 25 MiB upload/stream cap. |
| `AUDIO_MAX_DURATION_SECONDS` | `300` | Five-minute audio cap for the production profile. |
| `DATABASE_POOL_SIZE`, `DATABASE_MAX_OVERFLOW` | `5`, `5` | Bounds API database connections; one worker can use at most ten pooled connections. |

The backend image includes FFmpeg and runs the application as the `voxflow` user. Its entrypoint briefly starts with root only to set ownership of the mounted cache directory, then drops privileges before launching the app. Structured JSON logs include request ID, status, elapsed time, and Cloudflare's `CF-Ray` identifier where provided. Request and audio bodies are not logged.

## Migrations and release safety

The Blueprint runs `alembic -c /app/alembic.ini upgrade head` as Render's `preDeployCommand`. This is a paid web-service feature. Render runs it before starting the new application version; if the command fails, that deploy fails and the previous version remains in service. Do not run migrations from every web worker or from the app lifespan. The Docker image's default command still applies migrations for local Compose, while the Render Blueprint overrides the start command so production migrations run exactly once in pre-deploy.

For each schema change:

1. Create and review the Alembic revision in `backend/migrations/versions/`.
2. Run CI and test the migration against a disposable PostgreSQL database, including upgrade and application startup.
3. Use an expand/contract sequence for changes that old and new application versions may see during deployment: add compatible columns/indexes first, deploy code that supports both, backfill, then remove obsolete schema in a later release.
4. Deploy only a `main` commit with passing GitHub checks. Render's `autoDeployTrigger: checksPass` waits for the linked commit's GitHub checks.
5. Inspect Render pre-deploy logs and `alembic current`. Do not manually rerun a partially successful migration until its database state is understood.

Render's pre-deploy command runs separately from the app instance and does not mount the model-cache disk; migrations must not depend on that disk. Keep migrations short and database-only. Application startup loads Whisper under an 840-second limit, and Render's start command has a 15-minute ceiling. The persistent cache avoids fetching the model on ordinary restarts, but a new/empty disk requires a model download before `/api/ready` succeeds. Render cancels a deployment if the service does not become healthy within its health-check window.

## Health checks, timeouts, and shutdown

- `GET /api/health` remains a lightweight liveness response.
- Render probes `GET /api/ready`, which checks that the ASR engine exists and runs a bounded database `SELECT 1`.
- Model initialization is capped at 840 seconds; inference and semaphore waiting are capped at 180 seconds. Timed-out Python threads cannot be forcibly killed safely, so the service reserves the inference slot until the native operation exits and returns a `504` for timed-out upload requests. Shutdown drains active native work briefly and keeps the model referenced if a worker is still running.
- Uvicorn runs one worker with bounded request concurrency (50), WebSocket frame size (1 MiB), WebSocket queue (32), backlog (128), and 75-second keep-alive. Uploads and WebSocket sessions have separate 25 MiB audio limits; uploaded audio is capped at five minutes.
- Render sends `SIGTERM` during shutdown. The FastAPI lifespan closes the Whisper engine and SQLAlchemy pool. Uvicorn allows 240 seconds for graceful shutdown; Render allows up to 300 seconds before force termination. WebSocket clients should reconnect after a deployment and may need to retry interrupted sessions.
- The cache disk preserves Hugging Face and Torch caches. Render persistent disks are attached to one instance and disable zero-downtime deploys; budget for a brief interruption on backend deploys. A disk restore is not a database restore.

## Post-deploy verification

Use the actual URLs shown in the Render Dashboard; do not substitute localhost:

```sh
curl --fail --show-error https://<api-host>/api/health
curl --fail --show-error https://<api-host>/api/ready
curl --fail --show-error https://<frontend-host>/
```

Then verify in a real HTTPS browser session:

1. Confirm the frontend loads and the browser console has no CORS, mixed-content, or failed asset errors.
2. Register a disposable account, log in, and confirm cookie-authenticated history calls succeed.
3. Create a transcript with `POST /api/v1/transcriptions`, fetch it, update it, list/search it, and delete it. Confirm the record appears in the managed PostgreSQL database through the API.
4. Grant microphone access and record a short English sample, then a short Hindi sample. Confirm the browser's Network panel shows a `wss://<api-host>/ws/transcribe` handshake with status `101`, partial/final transcript events, and a saved history record.
5. Review the browser console and Render API logs for request IDs/errors. Verify that a wrong-origin request is rejected and the actual frontend origin is accepted.

These are operator checks to run after provisioning. This repository does not claim a live deployment or successful verification until the actual Render URLs have been tested.

## Backups and recovery

Use a paid Render Postgres plan for continuous point-in-time recovery. Render currently offers a 3-day recovery window on Hobby workspaces and 7 days on Pro or higher. PITR creates a **new** recovery database; it does not overwrite the original. On-demand logical exports are retained for seven days, so download exports needed for longer retention. Keep an additional encrypted backup outside Render for independent disaster recovery.

Create a portable custom-format backup before high-risk migrations and on a regular schedule. In a trusted shell, enter the external database URL without putting it in the command history:

```sh
read -rsp "External Render Postgres URL: " DATABASE_URL; echo
pg_dump --format=custom --no-owner --no-privileges --file="voxflow-$(date -u +%Y%m%dT%H%M%SZ).dump" "$DATABASE_URL"
unset DATABASE_URL
```

Store the backup in encrypted, access-controlled off-platform storage. Test restoration into an empty disposable database at least quarterly:

```sh
read -rsp "Disposable restore database URL: " RESTORE_DATABASE_URL; echo
pg_restore --dbname="$RESTORE_DATABASE_URL" --no-owner --no-privileges --verbose ./voxflow-backup.dump
unset RESTORE_DATABASE_URL
```

Never test a restore with `--clean` against production. For a production recovery, use the Render database Recovery page to create a PITR clone, validate it, then update the backend's database reference/connection string and deploy. Keep the original database until the recovered service and records are verified. Before deleting a database, export the needed data: deletion also removes its recovery history and exports.

## Local Docker Compose

The repository still includes a local stack for development and container checks:

```sh
cp .env.example .env
docker compose build
docker compose up -d
docker compose ps
docker compose logs
```

Compose runs the same containers with PostgreSQL on its private network and named volumes for database and Whisper cache. Use only local credentials in `.env`; the Docker contexts exclude environment files. `docker compose down` preserves volumes; `docker compose down -v` deletes them.

## Official Render references

- [Blueprint specification](https://render.com/docs/blueprint-spec)
- [Docker services](https://render.com/docs/docker)
- [Pre-deploy commands and deploy lifecycle](https://render.com/docs/deploys)
- [Health checks](https://render.com/docs/health-checks)
- [Persistent disks](https://render.com/docs/disks)
- [Postgres backups and recovery](https://render.com/docs/postgresql-backups)
- [Compute plans and pricing](https://render.com/docs/compute-plans)

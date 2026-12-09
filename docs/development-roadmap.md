# VoxFlow AI Development Roadmap

## Starting point

The workspace was inspected before planning. It contains no application files and is not a Git repository. Therefore every phase below is future work; no functionality, tests, GitHub repository, or cloud deployment is claimed as complete. This phase is limited to the requested planning documents.

## Implementation sequence

### Phase 1 — Repository and contracts

1. Initialize Git and establish a documented repository layout for `frontend/`, `backend/`, `docs/`, and deployment files.
2. Define environment configuration, `.gitignore`, local developer instructions, and API/protocol types.
3. Review the architecture and database/API decisions in these docs before implementing broad functionality.

**Exit:** clean project skeleton, agreed contracts, no secrets in source control.

### Phase 2 — Backend foundation and persistence

1. Create FastAPI app, settings, structured logging, health endpoints, and error envelope.
2. Add SQLAlchemy models for users, transcriptions, and finalized segments; create Alembic initial migration.
3. Implement repository/service boundaries and owner-scoped CRUD for transcription history, title, and segment edits.
4. Choose and implement auth (a minimal secure password flow or a documented external provider), including password hashing, token expiry/rotation, and rate limits.

**Exit:** migrated PostgreSQL schema and REST CRUD with authorization and validation.

### Phase 3 — Inference and real-time streaming

1. Add an inference interface and fake adapter for deterministic development.
2. Integrate Faster-Whisper with configurable multilingual model, CPU `int8` profile, model cache, bounded concurrency, and graceful startup/shutdown.
3. Implement authenticated WebSocket handshake, protocol validation, audio normalization, bounded buffering, optional Silero VAD, partial/final event semantics, stop/flush, and failure handling.
4. Persist final segments transactionally and expose readiness/metrics for database and model/worker state.

**Exit:** a local client or protocol harness can stream sample speech and retrieve the resulting persisted transcription. Benchmark CPU latency and memory before choosing defaults.

### Phase 4 — Frontend experience

1. Create Vite React TypeScript shell, routing, Tailwind, Axios client, typed REST integration, and auth flow.
2. Build recorder state machine with permission/error handling, audio framing, WebSocket lifecycle, and accessible controls.
3. Render clearly separated partial and final transcript text; implement stop/completion states.
4. Add history dashboard, pagination, detail, title/segment edits, deletion confirmation, and loading/empty/error states.

**Exit:** end-to-end manual workflow for record, finalize, browse, edit, and delete.

### Phase 5 — Quality and operational hardening

1. Add backend unit/integration tests, protocol tests, frontend unit/component tests, and a documented manual browser/audio smoke test.
2. Evaluate Hindi, English, and code-switched Hinglish samples for quality and latency; record model/runtime settings and known limitations.
3. Review security limits, ownership checks, retention, migration behavior, logging, and graceful shutdown.
4. Add Dockerfiles and Compose for CPU-first local development with PostgreSQL health checks and persistent DB volume.

**Exit:** reproducible local setup and CI-quality checks pass. Do not commit user recordings or secrets.

### Phase 6 — GitHub and cloud release

1. Create/publish the repository on GitHub after source and documentation are reviewable.
2. Configure GitHub Actions for lint, type checks, backend/frontend tests, migration validation, and Docker build; protect deployment secrets.
3. Deploy to a public container URL with managed/private PostgreSQL, TLS, health checks, resource limits, secret injection, and model cache strategy.
4. Verify production migration, registration/login, audio stream, CRUD, restart behavior, and public URL; document limitations and rollback steps.

**Exit:** public GitHub source and working cloud URL are verified. These are not available at the current planning stage.

## Testing strategy

- Backend unit tests: state transitions, ownership, validation, error mapping, transcript editing, and persistence rules.
- Database integration tests against PostgreSQL: Alembic upgrade, constraints, transaction rollback, pagination, and delete behavior. SQLite is not a full substitute for PostgreSQL semantics.
- Inference tests: fake adapter for deterministic API/protocol tests; separately run marked local model tests when weights are available. Avoid downloading large weights in every CI job.
- Audio/protocol tests: invalid encodings, sequence gaps/duplicates, size and duration limits, disconnect during processing, stop/flush, overload, model failure, and persistence failure.
- Frontend tests: recorder state transitions, permissions, partial revision replacement, final segment stability, REST CRUD states, and accessibility checks.
- End-to-end smoke test: authenticated recording with representative Hindi, English, and Hinglish samples, completion, history, edit, and delete. Browser microphone tests may need a controlled test device or fixture.
- Performance: measure time to first partial, finalization latency, CPU/memory, queue depth, and concurrent sessions on the target deployment class; set realistic budgets from results.

## Docker strategy

Use separate frontend and backend images plus PostgreSQL in local Compose. Keep development reload behavior in a dev override, not the production image. Backend defaults to CPU and configurable Faster-Whisper model/compute type; avoid GPU dependencies in the default image. Keep model cache outside ephemeral container storage when possible. Compose health checks gate backend readiness on database availability. Use non-root containers, pinned base/dependency versions, minimal runtime images, and `.dockerignore`. Do not bake credentials into images. Production PostgreSQL should be managed and private; Compose database is for local development only.

## GitHub Actions CI/CD

Suggested workflow stages:

1. On pull requests: format/lint, Python type/lint checks, frontend lint/typecheck, backend/frontend unit tests, PostgreSQL-backed integration tests, Alembic upgrade validation, and Docker build.
2. On protected-branch merge: build immutable tagged images and publish to a container registry using scoped secrets/identity.
3. Deployment: deploy to the selected cloud only after required checks; run a single migration step, wait for health checks, then promote traffic. Keep rollback to prior image and migration compatibility in mind.
4. Use dependency/security scanning where available, pin actions to reviewed versions, and avoid exposing deployment secrets to untrusted pull requests.

CI should use the fake inference adapter by default to avoid model downloads and flaky CPU timing. A scheduled or manually triggered job can evaluate real model quality against a consented, non-sensitive fixture set.

## Cloud deployment strategy

Start with a single CPU-capable container service and managed PostgreSQL in the same region. Terminate TLS at the platform ingress; restrict database ingress to the app. Set health/readiness probes, request and WebSocket idle timeouts, CPU/memory limits, and log retention. Confirm that the selected provider supports long-lived WebSockets and permits the model's memory footprint. Cache or pre-package model weights and measure cold-start impact. Configure backups and a tested restore process for production data.

One instance is an assignment-scale deployment and has a single point of failure. Multiple API replicas require shared authentication state if applicable, shared job/queue coordination, WebSocket routing strategy, and idempotent finalization. Scale inference workers separately only after throughput measurements. Do not advertise autoscaling or high availability until those pieces are implemented.

## Decisions to confirm during implementation

- Authentication provider and account lifecycle.
- Soft delete versus hard delete and any retention/audit requirement.
- Default Faster-Whisper model based on target CPU and quality/latency measurements.
- Browser audio encoding and framing supported by target browsers.
- Cloud provider, region, budget, and public repository ownership.
- Whether raw audio is ever retained (default plan: no).

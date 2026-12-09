# VoxFlow AI Architecture

## Status and scope

This document describes a proposed architecture for the technical assignment. The inspected workspace was empty and did not contain a Git repository or application code. All components and behaviors below are design targets, not claims about implemented or deployed functionality. This phase creates documentation only.

## Goals and constraints

- Deliver near-real-time speech-to-text for Hindi, English, and Hindi-English code-switching (Hinglish).
- Keep speech recognition self-hosted with Faster-Whisper; support CPU-only development and a later GPU deployment profile.
- Persist finalized transcripts in PostgreSQL, with a history dashboard and complete CRUD.
- Keep transport, inference, persistence, and UI responsibilities modular so inference can scale separately.
- Treat interim text as provisional and persisted final text as authoritative.

## System architecture

```mermaid
flowchart LR
  Browser[React + TypeScript client] -->|HTTPS REST| API[FastAPI API]
  Browser <-->|WSS audio and transcript events| WS[FastAPI WebSocket gateway]
  API --> Auth[Authentication and authorization]
  API --> DB[(PostgreSQL)]
  WS --> Session[Session / stream coordinator]
  Session --> VAD[Audio validation and optional Silero VAD]
  VAD --> Queue[Bounded inference queue]
  Queue --> Worker[Faster-Whisper worker]
  Worker --> Session
  Session -->|final segment / status| DB
  API -->|history and CRUD| DB
  Migrations[Alembic migrations] -. schema changes .-> DB
```

The browser captures microphone audio after an explicit user gesture and permission grant. It streams bounded audio frames over an authenticated WebSocket. FastAPI validates the connection and audio metadata, associates the stream with a user-owned transcription session, and passes audio through a bounded queue to an inference worker. The worker returns provisional segment updates and finalized segments. The coordinator emits events to the client and persists finalized segments and transcription metadata transactionally. REST endpoints handle listing, retrieval, edits, and deletion; WebSockets are for live sessions, not general CRUD.

For an initial single-instance assignment deployment, API and worker may run in one service process with a bounded in-memory queue. The interfaces should permit a later durable queue and separate worker service. Do not claim multi-instance WebSocket affinity or durable processing until implemented. PostgreSQL is the source of truth for completed data; transient partial text is not stored by default.

## Frontend architecture

Use a Vite React TypeScript application organized by feature, with shared UI and typed service boundaries:

```text
src/
  app/            routing, providers, application shell
  features/
    auth/         sign-in state and protected routes
    recorder/     microphone lifecycle, stream state, live transcript
    transcripts/  history, detail, edit, delete
  components/     reusable accessible UI
  lib/            Axios client, WebSocket client, errors, config
  types/          API and protocol types
```

The recorder owns `getUserMedia`, MediaRecorder/AudioWorklet lifecycle, permission state, audio chunk sequencing, reconnect policy, and explicit start/stop controls. Keep browser APIs behind a hook/service so UI state is testable. A recorder state machine should include idle, requesting-permission, connecting, recording, stopping, completed, and error. A transcript view distinguishes provisional segments (visually marked, replaceable, not saved) from finalized segments (stable and persisted). The history dashboard uses REST pagination and supports search/filter, detail, edit, and delete with confirmation and visible error/loading/empty states.

Use Axios for REST with centralized auth headers and normalized errors. Use a dedicated WebSocket service for the live protocol, typed JSON control/event messages, binary audio frames, heartbeat, and close handling. Tailwind and Lucide React are presentation tools; keep domain logic out of components. Provide keyboard-accessible controls, status text for assistive technology, and microphone permission guidance.

## Backend architecture

Proposed FastAPI package boundaries:

```text
backend/app/
  api/            REST routers and WebSocket endpoint
  core/           settings, logging, security, error mapping
  schemas/        Pydantic request/response/protocol models
  models/         SQLAlchemy ORM models
  repositories/   scoped persistence operations
  services/       transcription, authorization, lifecycle rules
  audio/          validation, framing, resampling, VAD
  inference/      engine interface and Faster-Whisper adapter
  workers/        bounded job execution and shutdown
  db/             engine, session, migration integration
```

Routers validate transport input and delegate to services. Services enforce ownership and lifecycle rules. Repositories perform user-scoped SQLAlchemy operations. Pydantic models define the public contract; SQLAlchemy models define persistence. Use dependency-injected sessions and settings, structured logs with request/session IDs, and centralized exception mapping. Never log raw audio, bearer tokens, or full transcript content by default.

## AI inference architecture

Define an inference interface that accepts normalized audio and options and yields segment updates, allowing tests to substitute a fake engine. The production adapter loads Faster-Whisper once per worker process, not once per request. Start with a multilingual `small` or configurable model on CPU; `base` is a faster, lower-accuracy development option, while `medium` is a quality/latency tradeoff for better hardware. Pin model selection in configuration and document download/cache requirements. Model weights are fetched during image build or mounted from a cache in deployment; never download them for every session.

Use CPU `int8` compute where supported, a conservative beam size, bounded concurrent inference, and configurable audio duration limits. Do not promise real-time latency on CPU: benchmark on target hardware and expose processing status. Auto-detection is the default; allow an explicit language hint (`hi`, `en`, or auto) without assuming that Hinglish is a separate language code. Evaluate code-switching on representative Hindi-English utterances. Persist detected language and model/config version for traceability. Separate decoding from transcript editing: user edits must not be silently overwritten by later inference.

## Real-time audio processing

The client negotiates a supported encoding/sample rate and sends sequenced binary chunks with small JSON control messages. The server enforces maximum message size, sample rate, channel count, duration, and per-user active session limits. Convert accepted audio to the model's expected mono float format, resampling only through a tested audio utility. Silero VAD is optional and configurable: it can suppress silence and segment speech, but must not discard utterances aggressively; retain a bypass for comparison and accessibility/testing.

The stream coordinator buffers only a bounded window. It submits speech windows to inference and emits interim updates as provisional. When a chunk/window is finalized (for example, by VAD endpointing, a bounded rolling window, or an explicit stop-and-flush), the server emits a final segment and persists it with ordering metadata. On stop, stop accepting audio, flush remaining buffered speech, wait for bounded in-flight work, persist final segments, and send a terminal completion event. If inference or persistence fails, send an error with a stable code and whether retry is safe; do not falsely report completion. A disconnect may leave a session recoverable as interrupted, with an explicit timeout cleanup policy.

### Partial versus finalized text

Partial text is a hypothesis for the current audio window. It may change, be retracted, or be replaced as more context arrives; it has a segment identifier and revision, is not included in completed history, and is not committed as a transcript by default. Final text is emitted only when the backend closes a segment, carries stable ordering/timing metadata, and is persisted transactionally. Corrections after finalization are explicit user edits recorded separately from model output. The UI must label these states and avoid presenting partial text as saved content.

## Error handling and observability

Use stable error codes and safe messages across REST and WebSocket. Handle invalid/unsupported audio, microphone denial, malformed protocol messages, expired auth, quota/rate limit, overloaded inference queue, model unavailable, database unavailable, and unexpected internal errors. Return correlation IDs; log state transitions and durations, not secrets/audio. Add health/readiness checks that distinguish API availability from database and model readiness. Track connection count, queue depth, inference latency, failure rate, and finalization/persistence outcomes. Set timeouts, bounded queues, maximum session duration, and graceful shutdown behavior.

## Security strategy

- Require TLS in deployment; use `wss://` for audio streams.
- Authenticate REST and WebSocket connections. Prefer short-lived access tokens; pass WebSocket credentials through a secure first-message auth handshake or secure same-site cookie rather than query strings that can be logged.
- Enforce user ownership on every transcript and live-session operation. Never trust client-supplied user IDs.
- Validate origins, payload sizes, MIME/codec, audio duration, language options, and JSON schemas; rate-limit login, session creation, and expensive inference.
- Use least-privilege database credentials, parameterized ORM operations, secret environment injection, and no committed secrets.
- Define retention and deletion behavior for transcript rows and any temporary audio. Do not persist raw audio unless a separately specified opt-in feature is added.
- Apply CORS narrowly, secure cookie flags if cookies are used, CSRF protection for cookie-authenticated state changes, and generic auth failure responses.

## Deployment shape

Docker Compose should provide local `frontend`, `backend`, and `postgres` services, with a persistent PostgreSQL volume and health checks. The backend image should support CPU inference by default and use a documented optional GPU profile only where the host runtime supports it. Production should terminate TLS at the cloud ingress/reverse proxy, keep PostgreSQL private, and inject secrets through the platform. A single small public instance is sufficient for an assignment demonstration but is a single point of failure; horizontal scaling requires shared session coordination, a shared queue, and WebSocket routing/affinity strategy.

Cloud options include a container platform (for example, Render, Fly.io, or a managed container service) plus managed PostgreSQL. Select a CPU instance sized from measured model memory/latency; do not deploy a GPU assumption. Configure persistent model cache or bake weights into an image when licensing and image size permit. The public URL and GitHub publication are future roadmap items; neither exists in the inspected workspace.

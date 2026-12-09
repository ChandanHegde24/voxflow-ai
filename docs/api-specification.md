# VoxFlow AI API Specification

## Status

The versioned FastAPI routes are implemented for health, transcription history CRUD, and uploaded-audio inference. Authentication-provider integration and WebSocket streaming remain future work; protected routes currently fail closed until trusted middleware supplies the verified principal.

## Conventions

- REST base path: `/api/v1` over HTTPS, JSON request/response bodies.
- IDs: UUID strings. Timestamps: ISO 8601 UTC. Durations and offsets: integer milliseconds.
- Authentication: short-lived bearer access token for REST. WebSocket authentication follows the handshake described below.
- Errors use a consistent envelope: `{ "error": { "code": "...", "message": "...", "request_id": "..." } }`. Never expose stack traces, SQL, model paths, or secrets.
- User ownership is derived from authenticated identity; clients never submit authoritative `user_id` values.

## REST endpoints

| Method and path | Purpose | Success |
|---|---|---|
| `POST /auth/register` | Create account if password auth is selected | `201` user summary |
| `POST /auth/login` | Authenticate and issue access token | `200` token and expiry |
| `POST /auth/refresh` | Rotate refresh credential if implemented | `200` token |
| `POST /auth/logout` | Revoke refresh session if supported | `204` |
| `GET /health/live` | Process liveness | `200` |
| `GET /health/ready` | Dependency readiness (DB; model only if eagerly loaded) | `200` or `503` |
| `POST /transcriptions/audio` | Upload audio for multilingual ASR and save non-empty result | `200` transcript and segments |
| `POST /transcriptions` | Create live transcription metadata; WebSocket connection starts audio | `201` transcription summary |
| `GET /transcriptions` | Paginated owner-scoped history | `200` page |
| `GET /transcriptions/{id}` | Retrieve owner-scoped transcription and final segments | `200` detail |
| `PATCH /transcriptions/{id}` | Update permitted metadata such as title | `200` updated summary |
| `DELETE /transcriptions/{id}` | Delete/soft-delete owned transcription | `204` |
| `PATCH /transcriptions/{id}/segments/{segment_id}` | Explicitly edit finalized segment text | `200` updated segment |
| `DELETE /transcriptions/{id}/segments/{segment_id}` | Optional: remove a final segment with audit semantics defined | `204` |

History supports `limit` (bounded, default 20), `cursor` or `offset` (choose one; cursor pagination is preferred), optional `status`, `language`, and search filters. Sort newest first with stable `(created_at, id)` ordering. Return `items` and `next_cursor`. Validate title/text lengths and reject edits to active sessions unless product rules explicitly permit them.

### Example create response

```json
{
  "id": "uuid",
  "status": "recording",
  "language": null,
  "started_at": "2026-12-09T12:00:00Z",
  "websocket_path": "/api/v1/transcriptions/uuid/stream"
}
```

### Example history response

```json
{
  "items": [
    {"id": "uuid", "title": null, "status": "completed", "language": "hi", "duration_ms": 18200, "created_at": "2026-12-09T12:00:00Z"}
  ],
  "next_cursor": null
}
```

## WebSocket protocol

Connect to `wss://<host>/api/v1/transcriptions/{id}/stream`. Authenticate with a short-lived first JSON message (or secure same-site cookie). Avoid credentials in URL query parameters. The server verifies that the transcription belongs to the principal and is in a streamable state before accepting audio.

### Client-to-server messages

JSON control messages:

```json
{"type":"auth","access_token":"<short-lived-token>","protocol_version":1}
{"type":"start","encoding":"webm_opus","sample_rate_hz":48000,"channels":1,"language_hint":"auto"}
{"type":"stop"}
{"type":"ping","client_time":"2026-12-09T12:00:00Z"}
```

After `start` is acknowledged, send binary audio frames. Each frame contains a small versioned header (or use a documented framing format) with monotonically increasing sequence number and payload; do not assume WebSocket frame boundaries equal audio codec frames. Cap payload size and reject sequence gaps beyond the configured tolerance. Client may send `cancel` to abandon the session; cancellation semantics must mark it interrupted/failed and discard unfinalized hypotheses.

### Server-to-client events

```json
{"type":"ready","transcription_id":"uuid","protocol_version":1}
{"type":"partial","segment_id":"uuid","revision":3,"text":"नमस्ते, I am","start_ms":0,"end_ms":2100}
{"type":"final","segment":{"id":"uuid","sequence":0,"text":"नमस्ते, I am here.","start_ms":0,"end_ms":2900}}
{"type":"status","status":"processing"}
{"type":"completed","transcription_id":"uuid","duration_ms":2900}
{"type":"error","code":"INFERENCE_OVERLOADED","message":"Transcription is temporarily busy.","retryable":true}
{"type":"pong","server_time":"2026-12-09T12:00:00Z"}
```

`partial` is provisional, revisioned, and may be replaced; it is not persisted and must not be shown as saved history. `final` is stable and persisted before or atomically with emission; clients should upsert by segment ID/sequence. `completed` is sent only after stop/flush and persistence succeed. If persistence cannot be confirmed, send an error and do not send `completed`.

### Close and error behavior

Use standard close codes where practical: normal closure after `completed`; policy violation for unsupported payload; application close code for auth/ownership failure. Error events include stable codes such as `AUTH_REQUIRED`, `SESSION_NOT_FOUND`, `INVALID_AUDIO`, `AUDIO_TOO_LARGE`, `RATE_LIMITED`, `INFERENCE_OVERLOADED`, `MODEL_UNAVAILABLE`, `PERSISTENCE_FAILED`, and `SESSION_TIMEOUT`. Messages are safe for display. Reconnect behavior must be explicit: do not blindly replay audio unless deduplication by transcription ID and sequence is implemented. Expired auth requires reconnect/re-authentication.

## Status model and idempotency

Proposed transcription statuses: `recording -> processing -> completed`; terminal alternatives are `failed` and `interrupted`. Reject invalid transitions. For REST create and mutation requests, support an idempotency key where retries could create duplicate sessions or edits. For audio, sequence numbers detect duplicates/gaps within a live connection; durable cross-connection replay is out of scope until explicitly designed.

## Security and limits

Require TLS, strict CORS/origin checks, authorization on every resource, bounded JSON/audio messages, maximum duration, per-user concurrent stream limit, and rate limiting. Validate protocol version and encoding/sample-rate allowlists. Do not log tokens or audio. Return generic auth failures and request IDs. Apply timeouts to auth, idle streams, inference, and database writes.
## Uploaded audio transcription

`POST /api/v1/transcriptions/audio` accepts multipart fields `audio` (required), `title` (optional), and `language_hint` (optional Whisper language code such as `en` or `hi`). An empty hint triggers automatic detection; `hinglish` is treated as auto-detection because Whisper has no Hinglish language ID. It returns completed text, detected language, language confidence, duration, segment start/end times, processing time, and `transcription_id` (null when silence yields no transcript).

The endpoint accepts at most `AUDIO_MAX_FILE_BYTES` (default 25 MiB) and `AUDIO_MAX_DURATION_SECONDS` (default 600 seconds). It returns 413 for size/duration limits, 415 for unsupported/corrupted containers, 422 for empty audio or an invalid language hint, and 503 when the model is unavailable. Requests require the verified principal supplied through the authentication dependency.

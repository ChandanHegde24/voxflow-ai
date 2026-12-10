# VoxFlow AI API Specification

## Status

The FastAPI routes are implemented for health, authentication, transcription history CRUD, uploaded-audio inference, and buffered WebSocket transcription.

## Authentication endpoints

All authentication routes are under `/api/v1/auth`:

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/register` | Create an account and start a session |
| POST | `/login` | Verify credentials and start a session |
| POST | `/refresh` | Rotate the one-time refresh credential |
| POST | `/logout` | Revoke the active server-side session |

The browser receives `voxflow_access` and `voxflow_refresh` as HTTP-only, SameSite cookies; neither token is returned in JSON. The access JWT lasts 15 minutes by default and references an `auth_sessions` row, so logout invalidates it immediately. Refresh credentials are random opaque values; only SHA-256 digests are stored, and each successful refresh revokes the old credential before issuing its replacement. Refresh credentials are scoped to `/api/v1/auth`; cookies are Secure when `AUTH_COOKIE_SECURE=true`. Set a random `AUTH_JWT_SECRET` of at least 32 bytes in the backend environment. Do not expose it through a `VITE_` variable.

Credential endpoints have per-process IP rate limits. Production deployments with multiple workers should enforce shared limits at the gateway. CORS requires explicit origins; unsafe browser requests and WebSocket upgrades with an unlisted Origin are rejected. Requests without an Origin are allowed for non-browser clients, which must protect their own credentials.

### Account data

`POST /register` accepts `email` and `password` (12–128 characters). `POST /login` accepts the same fields. Both return only the safe user representation (`id`, `email`, and timestamps). Login failures use a generic 401 response. A successful logout returns 204 and clears the cookies. Protected transcription REST routes and WebSockets authenticate from the HTTP-only access cookie. The server never accepts a client-supplied user ID as identity.

## Conventions

- REST base path: `/api/v1` over HTTPS, JSON request/response bodies.
- IDs: UUID strings. Timestamps: ISO 8601 UTC. Durations and offsets: integer milliseconds.
- Authentication: protected endpoints validate an access JWT from the HTTP-only `voxflow_access` cookie. The JWT must reference an active server-side session. WebSocket upgrades use the same access cookie. Credentials are never accepted as user IDs.
- Errors use a consistent envelope: `{ "error": { "code": "...", "message": "...", "request_id": "..." } }`. Never expose stack traces, SQL, model paths, or secrets.
- User ownership is derived from authenticated identity; clients never submit authoritative `user_id` values.

## REST endpoints

| Method and path | Purpose | Success |
|---|---|---|
| `POST /auth/register` | Create account and set HTTP-only session cookies | `201` safe user summary |
| `POST /auth/login` | Authenticate and set HTTP-only session cookies | `200` safe user summary |
| `POST /auth/refresh` | Rotate refresh credential and access JWT | `200` safe user summary |
| `POST /auth/logout` | Revoke active session and clear cookies | `204` |
| `GET /health/live` | Process liveness | `200` |
| `GET /health/ready` | Dependency readiness (DB; model only if eagerly loaded) | `200` or `503` |
| `POST /transcriptions/audio` | Upload audio for multilingual ASR and save non-empty result | `200` transcript and segments |
| `POST /transcriptions` | Create live transcription metadata; WebSocket connection starts audio | `201` transcription summary |
| `GET /transcriptions/dashboard` | Return owner-scoped total count, combined duration, per-language counts/durations, and five latest records | `200` dashboard statistics |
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

## WebSocket protocol (implemented)

Connect to `wss://<host>/ws/transcribe`. The connection requires the same trusted authentication provider as the REST API: middleware must attach a verified UUID to ASGI WebSocket state as `user_id`. Client-provided user IDs and URL tokens are not accepted. Use TLS in deployment and enforce an allowlisted browser `Origin` at the authentication middleware or gateway.

### Client messages

Send a JSON `start` message first. `codec` must match the selected browser encoder MIME type. Accepted values are `audio/webm`, `audio/webm;codecs=opus`, `audio/ogg`, `audio/ogg;codecs=opus`, `audio/mp4`, `audio/mpeg`, `audio/wav`, and `audio/x-wav`. Optional `language_hint` accepts a Whisper language code, `auto`, or `hinglish`; optional `title` is limited to 200 characters.

```json
{"type":"start","codec":"audio/webm;codecs=opus","language_hint":"auto","title":"Interview notes"}
```

After `session_started`, send binary WebSocket frames with the exact bytes emitted by one continuous `MediaRecorder` instance, in order. Do not decode/re-encode or independently wrap each event as a new file. The server appends frames to one container stream and decodes that growing stream for rolling inference. A base64 JSON alternative is supported: `{"type":"audio_chunk","data":"<base64>"}`. Empty chunks, unsupported codecs, malformed JSON/base64, chunks over 1 MiB, and streams exceeding `AUDIO_MAX_FILE_BYTES` receive an `error`; aggregate size overflow closes the connection.

```json
{"type":"pause"}
{"type":"resume"}
{"type":"stop"}
{"type":"cancel"}
```

`pause` flushes the current recording part and clears its encoded buffer. `resume` begins another part in the same logical session. `stop` flushes remaining speech, persists one completed history record for the authenticated owner when non-empty text exists, then emits completion. `cancel` discards buffered and accumulated output without persistence. A dropped connection discards unpersisted state.

### Server events

```json
{"type":"session_started","session_id":"uuid","timestamp":1765300000.0}
{"type":"partial_transcript","session_id":"uuid","segment_id":"uuid-partial","text":"The meeting starts","language":"en","timestamp":{"start":0.0,"end":4.0},"final":false}
{"type":"final_segment","session_id":"uuid","segment_id":"uuid-1","text":"The meeting starts now.","language":"en","timestamp":{"start":0.0,"end":3.2},"final":true}
{"type":"session_completed","session_id":"uuid","transcription_id":"uuid","text":"The meeting starts now.","language":"en","duration":3.2,"timestamp":1765300005.0,"final":true}
{"type":"error","code":"audio_too_large","message":"Audio stream exceeds the configured size limit.","session_id":"uuid","timestamp":1765300005.0}
```

`partial_transcript` is provisional, can be replaced by a later hypothesis, and is never persisted as a separate segment. `final_segment` is emitted for stable ASR segments; segment IDs are unique within the session. Clients should append each final ID once and replace the partial display. Finalized segments are persisted together in the completed transcription when `stop` succeeds. `session_completed.transcription_id` is null when the recording contains no recognized speech.

### Buffered streaming behavior and limits

Faster-Whisper is not token-streaming. This endpoint implements a buffered approximation: it waits at least two seconds between ASR calls, decodes the growing browser container, and transcribes an eight-second tail window. Consecutive windows overlap to retain context. Faster-Whisper's Silero VAD is applied when configured; older segments are promoted to finals. Pause/stop runs a final decode over the entire current recording part to improve language detection and transcript context, so completion can take longer than a partial. The shared service semaphore bounds concurrent model inference. Latency depends on chunk cadence, hardware, model size, and audio complexity; on CPU a partial may arrive several seconds after speech. Re-decoding the growing container costs increasing CPU and suits an initial single-process deployment rather than unbounded sessions.

Partials may change or disappear. Timestamp shifts between windows can still omit or repeat words. Language is detected at the window/session level, not reliably per code-switch. Hindi, English, and Hinglish need evaluation with representative speakers; Hinglish has no dedicated Whisper language ID and is not guaranteed verbatim. Clients should stop or pause to force a flush and must not treat a partial as saved history.

Authentication failures reject the handshake; protocol errors use safe display messages. Internal paths, model traces, and audio bytes are never returned. Deployments should enforce origin checks, TLS, per-user stream limits, idle timeouts, and rate limiting at the gateway.
## Status model and idempotency

Proposed transcription statuses: `recording -> processing -> completed`; terminal alternatives are `failed` and `interrupted`. Reject invalid transitions. For REST create and mutation requests, support an idempotency key where retries could create duplicate sessions or edits. For audio, sequence numbers detect duplicates/gaps within a live connection; durable cross-connection replay is out of scope until explicitly designed.

## Security and limits

Require TLS, strict CORS/origin checks, authorization on every resource, bounded JSON/audio messages, maximum duration, per-user concurrent stream limit, and rate limiting. Validate protocol version and encoding/sample-rate allowlists. Do not log tokens or audio. Return generic auth failures and request IDs. Apply timeouts to auth, idle streams, inference, and database writes.
## Uploaded audio transcription

`POST /api/v1/transcriptions/audio` accepts multipart fields `audio` (required), `title` (optional), and `language_hint` (optional Whisper language code such as `en` or `hi`). An empty hint triggers automatic detection; `hinglish` is treated as auto-detection because Whisper has no Hinglish language ID. It returns completed text, detected language, language confidence, duration, segment start/end times, processing time, and `transcription_id` (null when silence yields no transcript).

The endpoint accepts at most `AUDIO_MAX_FILE_BYTES` (default 25 MiB) and `AUDIO_MAX_DURATION_SECONDS` (default 600 seconds). It returns 413 for size/duration limits, 415 for unsupported/corrupted containers, 422 for empty audio or an invalid language hint, and 503 when the model is unavailable. Requests require the verified principal supplied through the authentication dependency.

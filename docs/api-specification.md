# VoxFlow AI API and WebSocket protocol

This document describes the routes implemented by `backend/app`. It does not describe planned segment APIs or proposed status transitions.

## Base URLs and authentication

- REST prefix: `/api/v1`
- Liveness/readiness routes: `/api/health` and `/api/ready`. They are also mounted at `/api/v1/health` and `/api/v1/ready`.
- WebSocket: `/ws/transcribe` (use `ws://` locally and `wss://` behind HTTPS).
- OpenAPI schema and interactive docs: `/openapi.json` and `/docs`.

Registration and login set `voxflow_access` and `voxflow_refresh` HTTP-only cookies. The access token is checked against a non-revoked `auth_sessions` row. Refresh rotates the one-time refresh token; only its SHA-256 digest is stored. The refresh cookie path is `/api/v1/auth`. In production, set `AUTH_COOKIE_SECURE=true` and explicit `CORS_ORIGINS` values. Browser writes and WebSocket handshakes with an unlisted origin are rejected. Rate limiting is per-process, so production with multiple workers needs a shared limiter or gateway policy.

The frontend currently has no login or registration screen. For local browser use, register or log in from Swagger UI at `/docs` and then use the app on the same hostname. Do not send user IDs as an authentication mechanism; ownership comes from the verified session.

## Implemented endpoint summary

| Method | Path | Access | Success |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | `200` liveness response |
| `GET` | `/api/ready` | Public | `200` when ASR and DB are ready; otherwise `503` |
| `POST` | `/api/v1/auth/register` | Public | `201` safe user fields and session cookies |
| `POST` | `/api/v1/auth/login` | Public | `200` safe user fields and session cookies |
| `POST` | `/api/v1/auth/refresh` | Refresh cookie | `200` safe user fields and rotated cookies |
| `POST` | `/api/v1/auth/logout` | Access cookie | `204` and cleared cookies |
| `POST` | `/api/v1/transcriptions/audio` | Access cookie | `200` ASR result; persists non-empty result |
| `POST` | `/api/v1/transcriptions` | Access cookie | `201` saved transcript |
| `GET` | `/api/v1/transcriptions` | Access cookie | `200` owner-scoped page |
| `GET` | `/api/v1/transcriptions/dashboard` | Access cookie | `200` owner-scoped totals and recent items |
| `GET` | `/api/v1/transcriptions/{transcription_id}` | Access cookie | `200` owned transcript |
| `PUT` | `/api/v1/transcriptions/{transcription_id}` | Access cookie | `200` updated title or edited text |
| `DELETE` | `/api/v1/transcriptions/{transcription_id}` | Access cookie | `204` |
| `WS` | `/ws/transcribe` | Access cookie | Authenticated audio session |

The auth endpoints can return `401` for invalid credentials/session, `409` for an already registered email, and `429` when the per-process auth rate limit is reached. Transcription records belonging to a different user are treated as not found.

## Authentication request bodies

Register and login accept JSON of this shape:

```json
{"email":"developer@example.com","password":"a-private-password-at-least-12-chars"}
```

Registration requires a password from 12 through 128 characters. Email is trimmed and lowercased. Responses include the user UUID, email, and timestamps; password material is never returned. Login failures use a generic message for an unknown email or incorrect password.

## Transcription REST API

### Upload audio

`POST /api/v1/transcriptions/audio` accepts `multipart/form-data` fields:

| Field | Required | Meaning |
| --- | --- | --- |
| `audio` | Yes | Audio file supported by the PyAV decoder |
| `title` | No | History title, up to 200 characters |
| `language_hint` | No | Whisper language code (for example `en` or `hi`), `auto`, or `hinglish` |

The JSON response includes `text`, `language`, `language_probability`, `duration`, `segments` (`start`, `end`, `text` in seconds), `processing_time_seconds`, and `transcription_id`. A silent result has an empty transcript and `transcription_id: null`; it does not create a history row. The configured default limits are 25 MiB and 600 seconds. `hinglish` maps to automatic detection because Whisper has no Hinglish token.

Common mapped statuses include `413` for configured size/duration limits, `415` for unsupported or corrupt audio, `422` for empty audio or invalid hints, `503` when ASR is unavailable, and `504` for inference timeout.

### Create a completed transcript

`POST /api/v1/transcriptions` accepts JSON:

```json
{
  "title": "Interview notes",
  "original_text": "The saved transcript text.",
  "edited_text": null,
  "language": "en",
  "duration": 12.345,
  "status": "completed"
}
```

`title` and `edited_text` are optional; `original_text` must be non-empty, `language` must be 2-16 characters, and `duration` is non-negative seconds. Only `completed` status is accepted for a new record.

### List and dashboard

`GET /api/v1/transcriptions` supports:

| Query | Default | Bounds/values |
| --- | --- | --- |
| `limit` | `20` | `1` through `100` |
| `offset` | `0` | `0` or greater |
| `search` | unset | 1-200 characters |
| `language` | unset | 2-16 characters |
| `sort` | `desc` | `asc` or `desc` |

The response has `items`, `total`, `limit`, and `offset`. `GET /api/v1/transcriptions/dashboard` returns `total_transcriptions`, `total_duration_seconds`, per-language count/duration entries, and `recent_transcriptions` (up to five latest records).

### Read, update, and delete

- `GET /api/v1/transcriptions/{id}` returns an owned record.
- `PUT /api/v1/transcriptions/{id}` accepts one or both of `title` and `edited_text`. It preserves `original_text` and rejects an empty update body.
- `DELETE /api/v1/transcriptions/{id}` permanently deletes an owned record and returns `204`.

## WebSocket protocol

Connect to `/ws/transcribe` with the browser's `voxflow_access` cookie. The origin must be in `CORS_ORIGINS`. Authentication happens during the upgrade; there is no user ID or URL token in the protocol.

### Start and audio messages

Send one start message first:

```json
{"type":"start","codec":"audio/webm;codecs=opus","language_hint":"auto","title":"Meeting notes"}
```

Accepted `codec` values are `audio/webm`, `audio/webm;codecs=opus`, `audio/ogg`, `audio/ogg;codecs=opus`, `audio/mp4`, `audio/mpeg`, `audio/wav`, and `audio/x-wav`. `language_hint` and `title` are optional. Title length is capped at 200 characters; language hint is capped at 16 characters and validated by the ASR service.

After the server emits `session_started`, send binary WebSocket frames containing ordered bytes from the same continuous MediaRecorder container. Do not wrap each timeslice as a separate audio file. Alternatively, send base64 JSON:

```json
{"type":"audio_chunk","data":"<base64-encoded audio bytes>"}
```

An individual chunk is capped at 1 MiB and the accumulated stream is limited by `AUDIO_MAX_FILE_BYTES`. Empty chunks, unsupported codecs, malformed control data, and invalid states produce an `error` event. Oversized messages/streams may close the socket.

### Control messages

```json
{"type":"pause"}
{"type":"resume"}
{"type":"stop"}
{"type":"cancel"}
```

- `pause` flushes the current audio part and resets its audio buffer.
- `resume` continues the same logical session with a new audio part.
- `stop` flushes the final part and saves a completed history record when recognized text is non-empty.
- `cancel` clears the buffered session and does not save it.
- A dropped connection discards any unsaved session state.

### Server events

The server emits JSON events. A partial is provisional and can change; clients should replace the previous draft rather than append each partial. Final segments should be appended once by `segment_id`.

```json
{"type":"session_started","session_id":"session-id","timestamp":1765300000.0}
{"type":"partial_transcript","session_id":"session-id","segment_id":"session-id-partial","text":"The meeting starts","language":"en","timestamp":{"start":0.0,"end":4.0},"final":false}
{"type":"final_segment","session_id":"session-id","segment_id":"session-id-1","text":"The meeting starts now.","language":"en","timestamp":{"start":0.0,"end":3.2},"final":true}
{"type":"session_completed","session_id":"session-id","transcription_id":"record-id","text":"The meeting starts now.","language":"en","duration":3.2,"timestamp":1765300005.0,"final":true}
{"type":"error","code":"audio_too_large","message":"Audio stream exceeds the configured size limit.","session_id":"session-id","timestamp":1765300005.0}
```

`transcription_id` is null when the stopped recording contains no recognized speech. Partial hypotheses are not independently persisted.

### Streaming behavior and limits

This is buffered streaming, not token-level inference. The service waits at least two seconds between calls and transcribes an overlapping eight-second tail window. Pause/stop performs a flush over the current audio part, which may take longer. Draft latency depends on chunk cadence, model size, and hardware; window boundaries can still cause omissions or repetitions. Language is detected for the clip/window, not reliably for each code-switch. Do not present partial text as saved history.

## More implementation details

- [ASR runtime configuration, limits, and evaluation](asr.md)
- [Database schema and migrations](database-design.md)
- [Deployment and post-deployment checks](deployment.md)

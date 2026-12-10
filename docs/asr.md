# Speech recognition service

## Runtime configuration

Install the inference extra with `python -m pip install -e ".\backend[dev,asr,postgres]"`. The app loads one Faster-Whisper model during FastAPI lifespan startup and releases it during shutdown. Defaults are `MODEL_SIZE=base`, `DEVICE=cpu`, and `COMPUTE_TYPE=int8`; the service runs decode and inference in worker threads so requests do not block the event loop. An async semaphore limits simultaneous inference (`ASR_CONCURRENCY`, default `1`).

The first start downloads model weights from Hugging Face and needs network access. CPU-only development is supported. A CUDA deployment must install a compatible CTranslate2 build and configure `DEVICE=cuda` and a supported GPU compute type such as `COMPUTE_TYPE=float16`. The code does not silently switch devices or quantization if that setup is invalid.

## Audio endpoint

`POST /api/v1/transcriptions/audio` accepts multipart form fields:

- `audio`: uploaded audio file
- `title`: optional history title
- `language_hint`: optional Whisper language code; leave empty for detection. `hinglish` maps to automatic detection because Whisper has no Hinglish language token. For Hindi-led code-switching, a `hi` hint can be tried and compared with automatic detection.

The endpoint returns text, detected language and confidence, decoded duration, finalized segment timestamps, processing time, and the history record ID when non-empty speech was saved. Empty/silent clips return an empty transcript without creating a history row. Audio is read in bounded memory and is not written to a server-visible temporary path. The upload size default is 25 MiB and the duration default is 600 seconds; configure `AUDIO_MAX_FILE_BYTES` and `AUDIO_MAX_DURATION_SECONDS` to suit deployment capacity. PyAV, distributed with the Faster-Whisper dependencies, decodes supported containers using FFmpeg libraries; unsupported, corrupt, or audio-less files receive safe client errors.

Built-in Silero VAD is enabled by default (`AUDIO_VAD_FILTER=true`) to reduce silence processing. It can be disabled for comparison. Whisper yields finalized segment results after each upload; this endpoint does not provide partial hypotheses or live microphone streaming.

The upload route uses the same verified-principal requirement as history CRUD. An authentication middleware/provider must attach the authenticated UUID as `request.state.user_id`; the API intentionally rejects unverified client-supplied IDs. The browser streaming approximation is documented in [the WebSocket API specification](./api-specification.md#websocket-protocol-implemented).

## Tests and evaluation

Fast unit/integration tests inject a fake engine and use generated audio for silence, corrupt-file, duration-limit, and lifecycle behavior. They do not assert a fixed real-model transcription. For model quality checks, use short licensed clips, log the model/version, language hint, runtime, language output, and compare words manually against the clip reference. Do not treat one speaker or clip as an accuracy guarantee.

Observed once in the current CPU-only Python 3.12 environment with Faster-Whisper `base`/`int8`: a 24.75-second synthetic English clip took 2.56 seconds; a 26.64-second CC0 Hindi reading took 3.50 seconds with auto-detection and 2.90 seconds with a Hindi hint. These are sample timings, not throughput guarantees. The same fixtures were sent through the real WebSocket path in ordered binary fragments; the Hindi file contains English-origin terms in Hindi sentences and is only a limited Hinglish-style check, not conversational code-switch validation.

## Limitations

- `base` is a small CPU-friendly development model; accuracy and throughput vary with accents, noise, microphone quality, and CPU. Larger models consume more RAM and increase latency.
- Whisper language detection selects a dominant language for a clip; code-switch boundaries are not exposed as language-specific labels.
- Hindi-English code-switching does not have a dedicated Whisper language token. Hindi-led Hinglish may be emitted in Devanagari, including English-origin words, while a forced English hint may translate Hindi instead of preserving the original speech. Roman-script Hinglish is not guaranteed and may need a separate transliteration or correction step.
- Proper names, numerals, technical vocabulary, and short/noisy speech need human review. The output is a draft transcript, not a guarantee of verbatim accuracy.
- WebSocket streaming re-decodes a growing container and runs rolling windows; latency is not token-level, and timestamp shifts may still cause omissions or repeats at window boundaries. Long-lived streams require a future incremental decoder/queue design.

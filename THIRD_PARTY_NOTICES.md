# Third-party notices

The [MIT License](LICENSE) applies to VoxFlow-authored software and documentation. It does not replace the separate terms of third-party software, model weights, or media in this repository.

## Dependency and runtime notes

The direct dependencies declared by the backend and frontend manifests were checked at a high level. This is not a complete inventory of every transitive package or binary in a built container. Check the relevant package metadata and upstream license before redistributing a modified dependency or container image.

| Component | License noted during review | Source |
| --- | --- | --- |
| Faster-Whisper | MIT | [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper) |
| CTranslate2 | MIT | [OpenNMT/CTranslate2](https://github.com/OpenNMT/CTranslate2) |
| Systran Faster-Whisper base model weights | The model repository declares MIT | [Systran/faster-whisper-base](https://huggingface.co/Systran/faster-whisper-base) |
| PyAV | BSD-3-Clause for PyAV source | [PyAV-Org/PyAV](https://github.com/PyAV-Org/PyAV) |
| Psycopg 3 | LGPL-3.0 | [psycopg/psycopg](https://github.com/psycopg/psycopg) |
| Backend direct dependencies (including FastAPI, SQLAlchemy, Alembic, Pydantic Settings, Argon2, PyJWT) | MIT or BSD-3-Clause; `python-multipart` is Apache-2.0; Psycopg is LGPL-3.0 | See [backend dependency declarations](backend/pyproject.toml) and each package's distribution metadata |
| Frontend direct dependencies (React, React Router, Axios, Lucide, Vite, Tailwind, TypeScript, test/lint tools) | Primarily MIT; Lucide React is ISC; TypeScript is Apache-2.0 | See [frontend dependency declarations](frontend/package.json) and each package's `license` metadata |

FFmpeg licensing depends on the build configuration. The backend Dockerfile installs the distribution-provided FFmpeg package; this repository does not pin or audit that binary's configure flags. FFmpeg is LGPL by default, and optional GPL components can change the applicable license. Review the exact package/build notices before redistributing a built image. See the [FFmpeg license notes](https://github.com/FFmpeg/FFmpeg/blob/master/LICENSE.md).

## Included evaluation audio

- `backend/tests/assets/english-synthetic.mp3`: synthetic Piper voice sample served by TryScriptorium, whose page describes this sample as free to use. Source: [TryScriptorium home page](https://tryscriptorium.com/). This is a test fixture, not a VoxFlow user recording.
- `backend/tests/assets/hindi-cc0-hinglish-reading.mp3`: one volunteer's Hindi read-speech clips from the Mozilla Common Voice 22.0 test split, combined as a short evaluation sample. The source page identifies the recording as CC0 1.0 and lists the clips: [sample provenance](https://tryscriptorium.com/samples/hi), [Mozilla Common Voice datasets](https://commonvoice.mozilla.org/en/datasets), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

These fixtures are intentionally included and are not recordings supplied by VoxFlow users. Avoid committing personal, client, medical, interview, or otherwise sensitive recordings. Add a new audio fixture only with documented provenance and redistribution permission; prefer synthetic or CC0 audio.

## Review scope

The direct dependencies declared in `backend/pyproject.toml` and `frontend/package.json` were reviewed for project-license compatibility at a high level. Many use permissive licenses; Psycopg is LGPL-3.0 and remains separately licensed. This review is not legal advice, does not enumerate all transitive dependencies, and does not certify the licensing of a deployment image or downloaded model artifact.

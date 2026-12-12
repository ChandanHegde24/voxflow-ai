# Contributing to VoxFlow AI

Thanks for considering a contribution. Keep changes focused, preserve current behavior unless the change intentionally updates it, and describe what you verified.

## Before opening an issue or pull request

- Search existing issues and pull requests first.
- For bugs, include steps to reproduce, expected behavior, actual behavior, and relevant sanitized logs.
- For feature proposals, describe the user problem and any API, privacy, or deployment impact.
- Never include passwords, tokens, production URLs containing credentials, raw request cookies, or private user transcripts in an issue.

## Local setup

Follow the Windows setup in the root [README](README.md), or use the Docker Compose quick start. Use local PostgreSQL and a private local `.env`; do not use production credentials.

## Checks

Run checks relevant to your change before opening a PR:

```powershell
# From repository root, with backend extras installed
python -m pytest backend/tests
python -m ruff check backend
python -m ruff format --check backend

Push-Location frontend
npm ci
npm test
npm run lint
npm run typecheck
npm run build
Pop-Location

docker compose config --quiet
```

The ordinary ASR tests use a fake inference engine. Real-model tests are opt-in and may download model weights:

```powershell
$env:RUN_ASR_SAMPLE_TESTS = "1"
python -m pytest backend/tests/test_asr_samples.py backend/tests/test_websocket_transcription.py -m asr_slow -s
Remove-Item Env:\RUN_ASR_SAMPLE_TESTS
```

Report skipped tests and environment limitations accurately. Do not describe a deployment or real transcription as verified unless you ran it.

## Audio, screenshots, and privacy

- Do not commit user, customer, employer, interview, medical, or other personal recordings or transcripts.
- Git ignores common local audio/video formats by default. The explicit exceptions under `backend/tests/assets/` are the documented synthetic and CC0 evaluation samples only.
- New audio fixtures require a short provenance note, a license/permission source, and confirmation that the sample contains no sensitive personal information.
- Screenshots should show the real app. Do not add fabricated accounts, transcripts, or performance numbers.
- Do not paste secrets into source, tests, screenshots, CI logs, or documentation. Use `.env.example` only for placeholders.

## Pull request guidance

- Keep the PR focused and explain user-visible behavior changes.
- Update API/protocol docs when a contract changes, including both frontend and backend where applicable.
- Update README/setup guidance when commands, dependencies, configuration, or limitations change.
- Include tests for changed behavior and screenshots for substantial UI changes.
- Ensure CI passes. Mention any remaining test skips, deployment gaps, or model-quality limitations.
- Do not bundle unrelated formatting, generated artifacts, build output, model weights, or local database files.

## License

By submitting a contribution, you agree that the contribution is offered under the repository's [MIT License](LICENSE), subject to the licenses of any third-party material you contribute.

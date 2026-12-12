# ASR evaluation audio

- `english-synthetic.mp3` is a synthetic Piper voice sample served on the TryScriptorium home page. That page describes the sample as free to use. Source: <https://tryscriptorium.com/>. It is not a VoxFlow user recording.
- `hindi-cc0-hinglish-reading.mp3` is a short reading sample made from one volunteer speaker in the Mozilla Common Voice 22.0 Hindi test split. The source identifies the recording as CC0 1.0 and lists the clip provenance at <https://tryscriptorium.com/samples/hi>. This is a limited read-speech check with English-origin terms, not conversational Hinglish.

The fixtures are only used by opt-in real-model checks. Normal unit tests use a fake ASR engine. Results vary by model and settings; tests check detected language and non-empty output rather than exact wording. See [third-party notices](../../../THIRD_PARTY_NOTICES.md) for licensing notes.

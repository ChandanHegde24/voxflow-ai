# ASR evaluation audio

- `english-synthetic.mp3`: synthetic speech sample served on the TryScriptorium homepage, described by its source as free to use. Source: <https://tryscriptorium.com/>. Reference begins: “Good morning everyone, let's start with the project update.”
- `hindi-cc0-hinglish-reading.mp3`: Hindi volunteer recording, Mozilla Common Voice 22.0 test split, CC0 1.0. The clip contains English-origin names/terms in Hindi sentences and is used as a limited read-speech code-switch test, not spontaneous conversational Hinglish. Source and license: <https://tryscriptorium.com/samples/hi>.

These samples are for manual/slow model evaluation and are not loaded by normal unit tests. ASR output is model-generated and can change by model version/settings; tests should check detected language and non-empty output rather than exact wording.

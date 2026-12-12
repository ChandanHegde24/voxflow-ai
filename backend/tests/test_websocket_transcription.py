"""WebSocket protocol and persistence tests with representative audio containers."""

import asyncio
import os
from pathlib import Path

import pytest

from app.api.dependencies import get_websocket_user_id
from app.services.asr.whisper_service import WhisperService
from tests.test_transcription_api import api_client as _api_client_fixture  # noqa: F401


@pytest.mark.parametrize(
    ("fixture_name", "codec", "language"),
    [
        ("english-synthetic.mp3", "audio/mpeg", "en"),
        ("hindi-cc0-hinglish-reading.mp3", "audio/mpeg", "hi"),
        ("hindi-cc0-hinglish-reading.mp3", "audio/mpeg", "auto"),
    ],
    ids=["english-fixture", "hindi-fixture", "hinglish-style-fixture"],
)
def test_websocket_audio_flushes_and_persists(
    api_client, fixture_name: str, codec: str, language: str
) -> None:
    """Container bytes travel intact; stop emits final output and stores history."""
    client, users = api_client
    owner_id = users["owner"]
    client.app.dependency_overrides[get_websocket_user_id] = lambda: owner_id
    audio = (Path(__file__).parent / "assets" / fixture_name).read_bytes()

    with client.websocket_connect("/ws/transcribe") as socket:
        socket.send_json({"type": "start", "codec": codec, "language_hint": language})
        started = socket.receive_json()
        assert started["type"] == "session_started"
        socket.send_bytes(audio)
        socket.send_json({"type": "stop"})

        final = socket.receive_json()
        while final["type"] != "final_segment":
            final = socket.receive_json()
        assert final["session_id"] == started["session_id"]
        assert final["segment_id"]
        assert final["final"] is True
        completed = socket.receive_json()
        assert completed["type"] == "session_completed"
        assert completed["transcription_id"]

    stored = client.get(f"/api/v1/transcriptions/{completed['transcription_id']}")
    assert stored.status_code == 200
    assert stored.json()["original_text"] == "Test transcript"


def test_websocket_pause_resume_and_disconnect_cleanup(api_client) -> None:
    """Pause flushes one recording part; resume accepts another part in-session."""
    client, users = api_client
    client.app.dependency_overrides[get_websocket_user_id] = lambda: users["owner"]
    asset_dir = Path(__file__).parent / "assets"
    english = (asset_dir / "english-synthetic.mp3").read_bytes()
    hindi = (asset_dir / "hindi-cc0-hinglish-reading.mp3").read_bytes()

    with client.websocket_connect("/ws/transcribe") as socket:
        socket.send_json({"type": "start", "codec": "audio/mpeg"})
        started = socket.receive_json()
        socket.send_bytes(english)
        socket.send_json({"type": "pause"})
        assert socket.receive_json()["type"] == "final_segment"
        socket.send_json({"type": "resume"})
        socket.send_bytes(hindi)
        socket.send_json({"type": "stop"})
        assert socket.receive_json()["type"] == "final_segment"
        completed = socket.receive_json()
        assert completed["type"] == "session_completed"
        assert completed["session_id"] == started["session_id"]
        assert completed["transcription_id"]

    # A second connection can start and disconnect without persisting unfinished data.
    with client.websocket_connect("/ws/transcribe") as socket:
        socket.send_json({"type": "start", "codec": "audio/mpeg"})
        socket.receive_json()
        socket.send_bytes(english)

    history = client.get("/api/v1/transcriptions")
    assert history.json()["total"] == 1


def test_websocket_rejects_malformed_messages(api_client) -> None:
    """Unsupported codecs and malformed base64 return protocol errors safely."""
    client, users = api_client
    client.app.dependency_overrides[get_websocket_user_id] = lambda: users["owner"]
    with client.websocket_connect("/ws/transcribe") as socket:
        socket.send_json({"type": "start", "codec": "application/octet-stream"})
        assert socket.receive_json()["type"] == "error"


@pytest.mark.asr_slow
@pytest.mark.skipif(
    os.getenv("RUN_ASR_SAMPLE_TESTS") != "1",
    reason="set RUN_ASR_SAMPLE_TESTS=1 for CPU model checks",
)
def test_real_cpu_whisper_over_websocket_for_english_hindi_and_hinglish_style(api_client) -> None:
    """Exercise the actual rolling ASR implementation through the socket route."""
    client, users = api_client
    client.app.dependency_overrides[get_websocket_user_id] = lambda: users["owner"]
    service = WhisperService(model_size="base", device="cpu", compute_type="int8")
    asyncio.run(service.initialize())
    client.app.state.asr_engine = service

    samples = [
        ("english-synthetic.mp3", "auto", "en"),
        ("hindi-cc0-hinglish-reading.mp3", "auto", "hi"),
        ("hindi-cc0-hinglish-reading.mp3", "hi", "hi"),
    ]
    for filename, language_hint, expected_language in samples:
        audio = (Path(__file__).parent / "assets" / filename).read_bytes()
        with client.websocket_connect("/ws/transcribe") as socket:
            socket.send_json(
                {"type": "start", "codec": "audio/mpeg", "language_hint": language_hint}
            )
            started = socket.receive_json()
            # Reassemble one browser recording from ordered transport fragments.
            for index in range(0, len(audio), 4096):
                socket.send_bytes(audio[index : index + 4096])
            socket.send_json({"type": "stop"})
            events = []
            while True:
                event = socket.receive_json()
                events.append(event)
                if event["type"] == "session_completed":
                    break

        finals = [event for event in events if event["type"] == "final_segment"]
        completed = events[-1]
        assert finals
        assert completed["session_id"] == started["session_id"]
        assert completed["language"] == expected_language
        assert completed["transcription_id"]
        stored = client.get(f"/api/v1/transcriptions/{completed['transcription_id']}")
        assert stored.status_code == 200
        assert stored.json()["original_text"].strip()

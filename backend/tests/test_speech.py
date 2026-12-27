from __future__ import annotations

from fastapi.testclient import TestClient

from app.api.routes import speech as speech_route


def test_edge_tts_health_checks_sonia_voice_without_synthesizing(
    client: TestClient, monkeypatch
) -> None:
    async def list_voices():
        return [{"ShortName": "en-IN-SoniaNeural", "FriendlyName": "Sonia"}]

    monkeypatch.setattr(speech_route.edge_tts, "list_voices", list_voices)

    response = client.get("/api/tts/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["available"] is True
    assert response.json()["voice"] == "en-IN-SoniaNeural"


def test_edge_tts_health_reports_unavailable_service(
    client: TestClient, monkeypatch
) -> None:
    async def list_voices():
        raise RuntimeError("network unavailable")

    monkeypatch.setattr(speech_route.edge_tts, "list_voices", list_voices)

    response = client.get("/api/tts/health")

    assert response.status_code == 503
    assert response.json()["detail"] == "Edge TTS is unavailable"


def test_synthesize_returns_mp3_audio_and_uses_configured_voice(
    client: TestClient, monkeypatch
) -> None:
    calls = []

    class FakeCommunicate:
        def __init__(self, text: str, voice: str) -> None:
            calls.append((text, voice))

        async def stream(self):
            yield {"type": "audio", "data": b"ID3-test-audio"}
            yield {"type": "SentenceBoundary", "text": "Hello"}
            yield {"type": "audio", "data": b"-more-audio"}

    monkeypatch.setattr(speech_route.edge_tts, "Communicate", FakeCommunicate)

    response = client.post("/api/tts/synthesize", json={"text": "  Hello world.  "})

    assert response.status_code == 200
    assert response.content == b"ID3-test-audio-more-audio"
    assert response.headers["content-type"].startswith("audio/mpeg")
    assert response.headers["cache-control"] == "no-store"
    assert calls == [("Hello world.", "en-IN-SoniaNeural")]


def test_synthesize_rejects_blank_text(client: TestClient) -> None:
    response = client.post("/api/tts/synthesize", json={"text": "   "})

    assert response.status_code == 422


def test_synthesize_reports_empty_audio(client: TestClient, monkeypatch) -> None:
    class FakeCommunicate:
        def __init__(self, text: str, voice: str) -> None:
            pass

        async def stream(self):
            yield {"type": "SentenceBoundary", "text": "Hello"}
            if False:
                yield {}

    monkeypatch.setattr(speech_route.edge_tts, "Communicate", FakeCommunicate)

    response = client.post("/api/tts/synthesize", json={"text": "Hello"})

    assert response.status_code == 502
    assert response.json()["detail"] == "Edge TTS returned no audio"

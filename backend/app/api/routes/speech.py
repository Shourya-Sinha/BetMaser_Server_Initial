from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone

import edge_tts
from fastapi import APIRouter, HTTPException, Response, status

from app.core.config import Settings, get_settings
from app.schemas.speech import SpeechHealthRead, SpeechLanguage, SpeechRequest


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/tts", tags=["speech"])


def _voice_for_language(settings: Settings, language: SpeechLanguage) -> str:
    if language == "hi":
        return settings.edge_tts_hindi_voice
    return settings.edge_tts_voice


async def _collect_audio(text: str, voice: str) -> bytes:
    """Collect the audio chunks from one explicit Edge TTS request."""
    communicate = edge_tts.Communicate(text=text, voice=voice)
    audio = bytearray()
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio":
            data = chunk.get("data")
            if data:
                audio.extend(data)
    return bytes(audio)


@router.get("/health", response_model=SpeechHealthRead)
async def edge_tts_health(language: SpeechLanguage = "en") -> SpeechHealthRead:
    """Check one language's voice catalog without starting synthesis."""
    settings = get_settings()
    voice_id = _voice_for_language(settings, language)
    try:
        voices = await asyncio.wait_for(
            edge_tts.list_voices(), timeout=settings.edge_tts_timeout_seconds
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Edge TTS health check timed out",
        ) from exc
    except Exception as exc:
        logger.warning("Edge TTS health check failed", exc_info=exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Edge TTS is unavailable",
        ) from exc

    voice = next(
        (item for item in voices if item.get("ShortName") == voice_id),
        None,
    )
    if voice is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Edge TTS voice {voice_id} is unavailable",
        )

    return SpeechHealthRead(
        status="ok",
        available=True,
        voice=voice_id,
        message=f"Edge TTS voice {voice_id} is available",
        checked_at=datetime.now(timezone.utc),
    )


@router.post("/synthesize")
async def synthesize_speech(request: SpeechRequest) -> Response:
    """Return an MP3 only when the client explicitly asks to speak an answer."""
    settings = get_settings()
    voice_id = _voice_for_language(settings, request.language)
    try:
        audio = await asyncio.wait_for(
            _collect_audio(request.text, voice_id),
            timeout=settings.edge_tts_timeout_seconds,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Edge TTS speech synthesis timed out",
        ) from exc
    except Exception as exc:
        logger.warning("Edge TTS speech synthesis failed", exc_info=exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Edge TTS speech synthesis is unavailable",
        ) from exc

    if not audio:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Edge TTS returned no audio",
        )

    return Response(
        content=audio,
        media_type="audio/mpeg",
        headers={
            "Cache-Control": "no-store",
            "Content-Disposition": 'inline; filename="answer.mp3"',
        },
    )

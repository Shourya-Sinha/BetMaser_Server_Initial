from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone

import edge_tts
from fastapi import APIRouter, HTTPException, Response, status

from app.core.config import get_settings
from app.schemas.speech import SpeechHealthRead, SpeechRequest


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/tts", tags=["speech"])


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
async def edge_tts_health() -> SpeechHealthRead:
    """Check the voice catalog without starting a speech synthesis request."""
    settings = get_settings()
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
        (item for item in voices if item.get("ShortName") == settings.edge_tts_voice),
        None,
    )
    if voice is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Edge TTS voice {settings.edge_tts_voice} is unavailable",
        )

    return SpeechHealthRead(
        status="ok",
        available=True,
        voice=settings.edge_tts_voice,
        message=f"Edge TTS voice {settings.edge_tts_voice} is available",
        checked_at=datetime.now(timezone.utc),
    )


@router.post("/synthesize")
async def synthesize_speech(request: SpeechRequest) -> Response:
    """Return an MP3 only when the client explicitly asks to speak an answer."""
    settings = get_settings()
    try:
        audio = await asyncio.wait_for(
            _collect_audio(request.text, settings.edge_tts_voice),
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

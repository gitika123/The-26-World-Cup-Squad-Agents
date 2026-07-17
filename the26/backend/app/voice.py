"""Voice endpoints (VOICE agent) — Deepgram Aura-2 TTS + Nova-3 STT.

The committee becomes AUDIBLE (4th sponsor tech). All routes under /api/voice:

    GET  /api/voice/health              → config status + persona→voice map (always 200)
    GET  /api/voice/tts?text=&persona=  → audio/mpeg stream (Aura-2), 503 without key
    POST /api/voice/stt                 → raw audio body (webm/opus) → {"transcript": ...}

Design notes
- Distinct Aura-2 voice per committee persona (see PERSONA_VOICES).
- [[cite:...]] markers are stripped before synthesis so citations are never read aloud.
- In-memory LRU cache keyed on (voice, cleaned text) — repeated arguments (replays,
  demo loops) never re-bill Deepgram and play back instantly.
- Keyless-friendly per CONTRACTS.md: without DEEPGRAM_API_KEY the health endpoint
  reports "unconfigured" and TTS/STT return a clear 503 — nothing crashes.
"""

from __future__ import annotations

import hashlib
import logging
import re
from collections import OrderedDict

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response

from app import config

logger = logging.getLogger("the26.voice")

router = APIRouter(prefix="/api/voice", tags=["voice"])

# ---------------------------------------------------------------------------
# Persona → Deepgram Aura-2 voice casting (docs: developers.deepgram.com/docs/tts-models)
# ---------------------------------------------------------------------------
PERSONA_VOICES: dict[str, str] = {
    # The Gaffer — gruff British baritone chairing the committee
    "gaffer": "aura-2-draco-en",
    # Tactical Scout — energetic, enthusiastic pitch for system fit
    "tactical": "aura-2-thalia-en",
    # Data Analyst — calm, smooth, professional (reads the numbers)
    "analyst": "aura-2-athena-en",
    # Durability Scout — calm, polite, measured risk assessment
    "durability": "aura-2-orion-en",
    # Devil's Advocate — sharp, expressive dissenting voice
    "advocate": "aura-2-hermes-en",
}
DEFAULT_VOICE = "aura-2-thalia-en"

# [[cite:usa-0001.per90.goals=0.41]] — verification markers, never read aloud
_CITE_RE = re.compile(r"\[\[cite:[^\]]*\]\]")
_WS_RE = re.compile(r"\s+")
MAX_TTS_CHARS = 300  # keep synthesis and playback brisk during the live debate

# ---------------------------------------------------------------------------
# In-memory LRU cache: sha1(voice|text) → mp3 bytes
# ---------------------------------------------------------------------------
_CACHE_MAX_ENTRIES = 64
_tts_cache: "OrderedDict[str, bytes]" = OrderedDict()


def _clean_text(text: str) -> str:
    """Strip citation markers + collapse whitespace before synthesis."""
    text = _CITE_RE.sub("", text)
    text = _WS_RE.sub(" ", text).strip()
    return text[:MAX_TTS_CHARS]


def _voice_for(persona: str) -> str:
    return PERSONA_VOICES.get(persona.strip().lower(), DEFAULT_VOICE)


def _cache_key(voice: str, text: str) -> str:
    return hashlib.sha1(f"{voice}|{text}".encode("utf-8")).hexdigest()


def _configured() -> bool:
    return bool(config.DEEPGRAM_API_KEY) and config.VOICE_PROVIDER == "deepgram"


def _require_key() -> None:
    if not _configured():
        raise HTTPException(
            status_code=503,
            detail=(
                "Voice provider not configured. Set VOICE_PROVIDER=deepgram and "
                "DEEPGRAM_API_KEY in the26/.env to enable Deepgram Aura-2 speech."
            ),
        )


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/health")
async def voice_health() -> dict:
    """Always 200 — the frontend uses this to decide whether to show voice UI."""
    return {
        "status": "ok" if _configured() else "unconfigured",
        "provider": config.VOICE_PROVIDER,
        "tts_model_family": "aura-2",
        "stt_model": config.DEEPGRAM_STT_MODEL,
        "voices": PERSONA_VOICES,
        "default_voice": DEFAULT_VOICE,
        "cache_entries": len(_tts_cache),
    }


@router.get("/tts")
async def tts(
    text: str = Query(..., min_length=1, max_length=2000),
    persona: str = Query("gaffer", max_length=24),
) -> Response:
    """Synthesize one committee argument with the persona's Aura-2 voice → MP3."""
    _require_key()
    clean = _clean_text(text)
    if not clean:
        raise HTTPException(status_code=400, detail="Nothing speakable after stripping cite markers.")

    voice = _voice_for(persona)
    key = _cache_key(voice, clean)
    cached = _tts_cache.get(key)
    if cached is not None:
        _tts_cache.move_to_end(key)
        return Response(
            content=cached,
            media_type="audio/mpeg",
            headers={"X-Voice-Cache": "hit", "X-Voice-Model": voice, "Cache-Control": "no-store"},
        )

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            res = await client.post(
                config.DEEPGRAM_TTS_URL,
                params={"model": voice},
                headers={
                    "Authorization": f"Token {config.DEEPGRAM_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={"text": clean},
            )
    except httpx.HTTPError as exc:
        logger.warning("Deepgram TTS request failed: %s", exc)
        raise HTTPException(status_code=502, detail=f"Deepgram TTS unreachable: {exc}") from exc

    if res.status_code != 200:
        detail = res.text[:300]
        logger.warning("Deepgram TTS %s: %s", res.status_code, detail)
        raise HTTPException(status_code=502, detail=f"Deepgram TTS error {res.status_code}: {detail}")

    audio = res.content
    _tts_cache[key] = audio
    _tts_cache.move_to_end(key)
    while len(_tts_cache) > _CACHE_MAX_ENTRIES:
        _tts_cache.popitem(last=False)  # evict least-recently-used

    return Response(
        content=audio,
        media_type="audio/mpeg",
        headers={"X-Voice-Cache": "miss", "X-Voice-Model": voice, "Cache-Control": "no-store"},
    )


@router.post("/stt")
async def stt(request: Request) -> dict:
    """Transcribe a raw audio body (webm/opus from MediaRecorder) via Nova-3.

    Send the recorded Blob as the request body with its Content-Type
    (e.g. `audio/webm;codecs=opus`) — no multipart wrapper needed.
    """
    _require_key()
    audio = await request.body()
    if not audio or len(audio) < 64:
        raise HTTPException(status_code=400, detail="Empty or too-short audio body.")
    content_type = request.headers.get("content-type") or "audio/webm"
    if content_type.startswith("multipart/"):
        raise HTTPException(
            status_code=415,
            detail="Send the raw audio blob as the request body (Content-Type: audio/webm), not multipart.",
        )

    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            res = await client.post(
                config.DEEPGRAM_STT_URL,
                params={"model": config.DEEPGRAM_STT_MODEL, "smart_format": "true", "language": "en"},
                headers={
                    "Authorization": f"Token {config.DEEPGRAM_API_KEY}",
                    "Content-Type": content_type,
                },
                content=audio,
            )
    except httpx.HTTPError as exc:
        logger.warning("Deepgram STT request failed: %s", exc)
        raise HTTPException(status_code=502, detail=f"Deepgram STT unreachable: {exc}") from exc

    if res.status_code != 200:
        detail = res.text[:300]
        logger.warning("Deepgram STT %s: %s", res.status_code, detail)
        raise HTTPException(status_code=502, detail=f"Deepgram STT error {res.status_code}: {detail}")

    try:
        body = res.json()
        alt = body["results"]["channels"][0]["alternatives"][0]
        transcript = (alt.get("transcript") or "").strip()
        confidence = float(alt.get("confidence") or 0.0)
    except (KeyError, IndexError, ValueError, TypeError) as exc:
        raise HTTPException(status_code=502, detail="Unexpected Deepgram STT response shape.") from exc

    return {"transcript": transcript, "confidence": confidence, "model": config.DEEPGRAM_STT_MODEL}

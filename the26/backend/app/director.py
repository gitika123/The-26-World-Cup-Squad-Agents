"""Director endpoints — human-in-the-loop Sporting Director flows.

    GET /api/director/why?nation=&player_id=&press=&youth=&flair=&durability=&opponent=
        → one cited, guardrails-verified persona justification (JSON)
    GET /api/director/challenge/stream?nation=&player_id=&case=&alt_player_id=&…brief…
        → SSE challenge session (§5 event shapes, each tagged context:"challenge")

Kept in its own APIRouter so main.py only needs a single include line.
Fully keyless: mock LLM → template voices, mock guardrails → real cite checks.
"""

from __future__ import annotations

import json
import logging
from typing import AsyncIterator, Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.providers.guardrails import get_guardrails
from app.providers.llm import get_llm
from app.services import vectorstore

logger = logging.getLogger("the26.director")

router = APIRouter(prefix="/api/director", tags=["director"])

SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


def _load_engine():
    """Lazy import so a broken committee module degrades to a clear 503."""
    try:
        from app.committee.engine import CommitteeEngine  # noqa: PLC0415
        from app.committee.selection import Brief  # noqa: PLC0415
        return CommitteeEngine, Brief
    except Exception as exc:  # pragma: no cover
        logger.warning("Committee engine unavailable for director: %s", exc)
        raise HTTPException(status_code=503, detail=f"Committee engine unavailable: {exc}")


def _make_engine():
    CommitteeEngine, Brief = _load_engine()
    engine = CommitteeEngine(
        store=vectorstore.get_store(), llm=get_llm(), guardrails=get_guardrails()
    )
    return engine, Brief


@router.get("/why")
async def director_why(
    nation: str = Query(..., min_length=2, max_length=40),
    player_id: str = Query(..., min_length=3, max_length=40),
    press: float = Query(0.5, ge=0.0, le=1.0),
    youth: float = Query(0.5, ge=0.0, le=1.0),
    flair: float = Query(0.5, ge=0.0, le=1.0),
    durability: float = Query(0.5, ge=0.0, le=1.0),
    opponent: Optional[str] = Query(None, max_length=40),
):
    """'WHY HIM?' — one cited persona justification for a confirmed pick."""
    guardrails = get_guardrails()
    input_text = " ".join(part for part in (nation, player_id, opponent or "") if part)
    verdict = await guardrails.check_input(input_text)
    if not verdict.get("allowed", False):
        raise HTTPException(
            status_code=422,
            detail={"message": verdict.get("reason", "Blocked by Enkrypt AI"),
                    "detectors": verdict.get("detectors", [])},
        )
    # Guardrails run before engine construction: no Lyzr or Qdrant object/call is
    # reached for rejected director input.
    engine, Brief = _make_engine()
    brief = Brief.make(press=press, youth=youth, flair=flair,
                       durability=durability, opponent=opponent)
    result = await engine.justify_pick(nation, player_id, brief)
    if result.get("error"):
        raise HTTPException(status_code=404, detail=result["error"])
    return result


async def _challenge_sse(run: AsyncIterator[dict]) -> AsyncIterator[str]:
    got_done = False
    try:
        async for event in run:
            if not isinstance(event, dict):
                continue
            if event.get("type") == "done":
                got_done = True
            yield _sse(event)
    except Exception as exc:  # never crash the stream
        logger.exception("Director challenge stream crashed")
        yield _sse({"type": "error", "message": f"Challenge stream failed: {exc}",
                    "context": "challenge"})
    finally:
        if not got_done:
            yield _sse({"type": "done", "context": "challenge"})


@router.get("/challenge/stream")
async def director_challenge_stream(
    nation: str = Query(..., min_length=2, max_length=40),
    player_id: str = Query(..., min_length=3, max_length=40),
    case: str = Query(..., min_length=3, max_length=600),
    alt_player_id: Optional[str] = Query(None, max_length=40),
    press: float = Query(0.5, ge=0.0, le=1.0),
    youth: float = Query(0.5, ge=0.0, le=1.0),
    flair: float = Query(0.5, ge=0.0, le=1.0),
    durability: float = Query(0.5, ge=0.0, le=1.0),
    opponent: Optional[str] = Query(None, max_length=40),
):
    """CHALLENGE THIS PICK — the director argues; the committee answers (SSE)."""
    guardrails = get_guardrails()
    input_text = " ".join(
        part for part in (nation, player_id, case, alt_player_id or "", opponent or "") if part
    )
    verdict = await guardrails.check_input(input_text)
    if not verdict.get("allowed", False):
        async def blocked() -> AsyncIterator[str]:
            yield _sse({
                "type": "error",
                "code": "ENKRYPT_BLOCKED",
                "message": verdict.get("reason", "Blocked by Enkrypt AI"),
                "detectors": verdict.get("detectors", []),
                "context": "challenge",
            })
            yield _sse({"type": "done", "context": "challenge"})
        return StreamingResponse(
            blocked(), media_type="text/event-stream", headers=SSE_HEADERS
        )
    # Do not construct the committee engine until Enkrypt allows the case.
    engine, Brief = _make_engine()
    brief = Brief.make(press=press, youth=youth, flair=flair,
                       durability=durability, opponent=opponent)
    run = engine.run_challenge(
        nation, player_id, case, alt_player_id=alt_player_id or None, brief=brief
    )
    return StreamingResponse(
        _challenge_sse(run), media_type="text/event-stream", headers=SSE_HEADERS
    )

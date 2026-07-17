"""The 26 — FastAPI backend (CONTRACTS.md §6). Port 8080, all routes under /api.

Runs fully keyless: mock LLM + mock guardrails + embedded local Qdrant. The
committee engine (app/committee/, built by another agent) is imported lazily so
this app boots and serves nations/players/replay even if that module is absent —
committee endpoints then return a clear 503.
"""

from __future__ import annotations

import asyncio
import json
import logging
import random
from pathlib import Path
from typing import AsyncIterator, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app import config, telemetry
from app.providers.guardrails import get_guardrails
from app.providers.llm import get_llm
from app.services import explorer, scout, vectorstore

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("the26.api")

app = FastAPI(title="The 26 — AI Squad Selection Committee", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from app.voice import router as _voice_router; app.include_router(_voice_router)  # VOICE agent — Deepgram Aura-2 TTS + Nova-3 STT (app/voice.py)  # noqa: E402,E702

SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",  # nginx: no proxy buffering for SSE
}

# The 12 curated demo nations (SPEC.md §4). Only USA + England ship with data.
NATIONS: list[dict] = [
    {"code": "USA", "name": "United States", "flag": "\U0001F1FA\U0001F1F8", "curated": True},
    {"code": "England", "name": "England", "flag": "\U0001F3F4\U000E0067\U000E0062\U000E0065\U000E006E\U000E0067\U000E007F", "curated": True},
    {"code": "Mexico", "name": "Mexico", "flag": "\U0001F1F2\U0001F1FD", "curated": False},
    {"code": "Canada", "name": "Canada", "flag": "\U0001F1E8\U0001F1E6", "curated": False},
    {"code": "France", "name": "France", "flag": "\U0001F1EB\U0001F1F7", "curated": False},
    {"code": "Brazil", "name": "Brazil", "flag": "\U0001F1E7\U0001F1F7", "curated": False},
    {"code": "Argentina", "name": "Argentina", "flag": "\U0001F1E6\U0001F1F7", "curated": False},
    {"code": "Germany", "name": "Germany", "flag": "\U0001F1E9\U0001F1EA", "curated": False},
    {"code": "Spain", "name": "Spain", "flag": "\U0001F1EA\U0001F1F8", "curated": False},
    {"code": "Portugal", "name": "Portugal", "flag": "\U0001F1F5\U0001F1F9", "curated": False},
    {"code": "Japan", "name": "Japan", "flag": "\U0001F1EF\U0001F1F5", "curated": False},
    {"code": "Morocco", "name": "Morocco", "flag": "\U0001F1F2\U0001F1E6", "curated": False},
]
_NATION_CODES = {n["code"].lower(): n["code"] for n in NATIONS}


def _normalize_nation(nation: str) -> str:
    """Map case-insensitive input to the canonical nation code (e.g. usa → USA)."""
    return _NATION_CODES.get(nation.strip().lower(), nation.strip())


def _sse(event: dict) -> str:
    """Serialize one event per CONTRACTS.md §5: `data: {json}\n\n`."""
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


def _load_committee_engine():
    """Lazy import of the COMMITTEE agent's module (may not exist yet).

    Returns the CommitteeEngine class or raises HTTPException(503).
    """
    try:
        from app.committee.engine import CommitteeEngine  # noqa: PLC0415
        return CommitteeEngine
    except Exception as exc:  # ImportError or a broken module — either way: 503
        logger.warning("Committee engine unavailable: %s", exc)
        raise HTTPException(
            status_code=503,
            detail=(
                "Committee engine not available (app/committee/ missing or broken). "
                "Use /api/replay/select for the recorded session. "
                f"Underlying error: {exc.__class__.__name__}: {exc}"
            ),
        )


def _recording_path(kind: str, nation: str) -> Path:
    config.RECORDINGS_DIR.mkdir(parents=True, exist_ok=True)
    return config.RECORDINGS_DIR / f"last_{kind}_{nation.lower()}.jsonl"


async def _stream_committee(
    kind: str,
    nation: str,
    run: AsyncIterator[dict],
) -> AsyncIterator[str]:
    """Stream engine events as SSE while recording them to a .jsonl session file.

    Recording one event per line powers replay creation (fixtures + fallback).
    """
    record_file = _recording_path(kind, nation)
    events: list[dict] = []
    got_done = False
    try:
        async for event in run:
            if not isinstance(event, dict):
                continue
            events.append(event)
            if event.get("type") == "done":
                got_done = True
            yield _sse(event)
        if not got_done:
            done = {"type": "done"}
            events.append(done)
            yield _sse(done)
    except Exception as exc:
        logger.exception("Committee %s stream for %s crashed", kind, nation)
        err = {"type": "error", "message": f"Committee stream failed: {exc}"}
        events.append(err)
        yield _sse(err)
    finally:
        try:
            with record_file.open("w", encoding="utf-8") as fh:
                for ev in events:
                    fh.write(json.dumps(ev, ensure_ascii=False) + "\n")
            logger.info("Recorded %d events → %s", len(events), record_file.name)
        except Exception as exc:
            logger.warning("Failed to write recording %s: %s", record_file, exc)


async def _guardrail_blocked_stream(reason: str) -> AsyncIterator[str]:
    yield _sse({"type": "error", "message": f"Input blocked by guardrails: {reason}"})
    yield _sse({"type": "done"})


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/api/health")
async def health() -> dict:
    committee_available = True
    try:
        from app.committee.engine import CommitteeEngine  # noqa: F401, PLC0415
    except Exception:
        committee_available = False
    return {
        "status": "ok",
        "providers": {
            "llm": config.LLM_PROVIDER,
            "guardrails": config.GUARDRAILS_PROVIDER,
            "qdrant": config.QDRANT_MODE,
        },
        "committee_available": committee_available,
    }


@app.get("/api/nations")
async def nations() -> list[dict]:
    """Curated flag is computed live: a nation is committee-ready when its pool
    can field a legal 26 (GK>=4, DEF>=11, MID>=10, FWD>=8)."""
    try:
        from app.services import explorer

        depth = {
            n["nation"]: n.get("pos_groups", {})
            for n in explorer.facets().get("nations", [])
        }
    except Exception:
        depth = {}
    out = []
    for nation in NATIONS:
        pos = depth.get(nation["code"], {})
        ready = (
            pos.get("GK", 0) >= 4
            and pos.get("DEF", 0) >= 11
            and pos.get("MID", 0) >= 10
            and pos.get("FWD", 0) >= 8
        )
        out.append({**nation, "curated": ready or nation["curated"], "pool": sum(pos.values())})
    return out


@app.get("/api/players")
async def players(nation: str = Query(..., min_length=2, max_length=40)) -> list[dict]:
    return vectorstore.list_players(_normalize_nation(nation))


@app.get("/api/committee/select/stream")
async def committee_select_stream(
    nation: str = Query(..., min_length=2, max_length=40),
    # Sporting Director brief (DIRECTOR agent) — all optional, 0.5 = neutral default
    opponent: Optional[str] = Query(None, max_length=40),
    press: float = Query(0.5, ge=0.0, le=1.0),
    youth: float = Query(0.5, ge=0.0, le=1.0),
    flair: float = Query(0.5, ge=0.0, le=1.0),
    durability: float = Query(0.5, ge=0.0, le=1.0),
):
    nation = _normalize_nation(nation)
    engine_cls = _load_committee_engine()  # 503 before streaming starts if missing

    guardrails = get_guardrails()
    verdict = await guardrails.check_input(nation)
    if not verdict.get("allowed", False):
        return StreamingResponse(
            _guardrail_blocked_stream(verdict.get("reason", "not allowed")),
            media_type="text/event-stream",
            headers=SSE_HEADERS,
        )

    engine = engine_cls(store=vectorstore.get_store(), llm=get_llm(), guardrails=guardrails)
    # Build the director's brief; degrade to the legacy call if the committee
    # module predates brief support (keeps the §3 contract intact either way).
    try:
        from app.committee.selection import Brief  # noqa: PLC0415

        brief = Brief.make(
            press=press, youth=youth, flair=flair, durability=durability,
            opponent=_normalize_nation(opponent) if opponent else None,
        )
        run = engine.run_selection(nation, brief)
    except Exception:
        run = engine.run_selection(nation)
    return StreamingResponse(
        _stream_committee("select", nation, run),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


@app.get("/api/committee/whatif/stream")
async def committee_whatif_stream(
    nation: str = Query(..., min_length=2, max_length=40),
    player_id: str = Query(..., min_length=3, max_length=40),
):
    nation = _normalize_nation(nation)
    engine_cls = _load_committee_engine()

    guardrails = get_guardrails()
    verdict = await guardrails.check_input(f"{nation} {player_id}")
    if not verdict.get("allowed", False):
        return StreamingResponse(
            _guardrail_blocked_stream(verdict.get("reason", "not allowed")),
            media_type="text/event-stream",
            headers=SSE_HEADERS,
        )

    engine = engine_cls(store=vectorstore.get_store(), llm=get_llm(), guardrails=guardrails)
    return StreamingResponse(
        _stream_committee("whatif", nation, engine.run_whatif(nation, player_id)),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


# ---------------------------------------------------------------------------
# Scout (SSE) — free-text player search over the whole World Cup pool
# ---------------------------------------------------------------------------

async def _scout_sse(q: str) -> AsyncIterator[str]:
    async for event in scout.run_scout(q):
        if isinstance(event, dict):
            yield _sse(event)


@app.get("/api/scout/stream")
async def scout_stream(q: str = Query(..., min_length=2, max_length=300)):
    """SSE scout session: guardrails.check → lyzr.parse → qdrant.search →
    dossier + guardrails.verify (CONTRACTS.md §5 event vocabulary)."""
    return StreamingResponse(
        _scout_sse(q),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


# ---------------------------------------------------------------------------
# Explorer (JSON) — nation-first World Cup pool browsing
# ---------------------------------------------------------------------------

@app.get("/api/explorer/pool")
async def explorer_pool(
    nation: str = Query(..., min_length=2, max_length=40),
    pos_group: Optional[str] = Query(None, max_length=3),
    sort: str = Query("minutes", max_length=20),
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    nation = _normalize_nation(nation)
    sort = sort.strip().lower()
    # The frontend sends per90 sorts as `xg90`/`goals90`/`key_passes90`/... —
    # accept those slugs by stripping the trailing "90" (e.g. xg90 → xg).
    if sort not in explorer.SORT_KEYS and sort.endswith("90") and sort[:-2] in explorer.PER90_SORT_KEYS:
        sort = sort[:-2]
    if sort not in explorer.SORT_KEYS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid sort '{sort}'. Allowed: {', '.join(explorer.SORT_KEYS)}",
        )
    pg = pos_group.strip().upper() if pos_group else None
    if pg and pg not in ("GK", "DEF", "MID", "FWD"):
        raise HTTPException(status_code=400, detail="pos_group must be GK|DEF|MID|FWD")
    return explorer.pool(nation, pg, sort, limit, offset)


@app.get("/api/explorer/player/{player_id}")
async def explorer_player(player_id: str):
    player = explorer.player_detail(player_id)
    if player is None:
        raise HTTPException(status_code=404, detail=f"Unknown player_id: {player_id}")
    return player


@app.get("/api/explorer/similar/{player_id}")
async def explorer_similar(
    player_id: str,
    limit: int = Query(8, ge=1, le=25),
    same_nation: bool = Query(False),
):
    result = explorer.similar(player_id, limit=limit, same_nation=same_nation)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Unknown player_id: {player_id}")
    return result


@app.get("/api/explorer/facets")
async def explorer_facets():
    return explorer.facets()


# ---------------------------------------------------------------------------
# Sponsor telemetry
# ---------------------------------------------------------------------------

@app.get("/api/sponsors/stats")
async def sponsors_stats() -> dict:
    """Live sponsor-usage counters (Lyzr calls, Qdrant searches/recommends,
    Enkrypt input checks + citation verdicts)."""
    return telemetry.snapshot()


@app.post("/api/sponsors/claims")
async def sponsors_claims(report: dict) -> dict:
    """Frontend-verified citation verdicts (replay mode / client cross-checks
    that never hit guardrails server-side) so Sponsor Pulse counts every cite.
    Values are clamped — this is a telemetry hint, not a trusted input."""
    verified = max(0, min(int(report.get("verified", 0) or 0), 200))
    flagged = max(0, min(int(report.get("flagged", 0) or 0), 200))
    if verified or flagged:
        telemetry.record_claims(verified=verified, flagged=flagged)
    return telemetry.snapshot()


def _find_replay_file(nation: str) -> Optional[Path]:
    """Fixture first (fixtures/replay_{nation}.jsonl), else last live recording."""
    fixture = config.FIXTURES_DIR / f"replay_{nation.lower()}.jsonl"
    if fixture.is_file():
        return fixture
    recording = _recording_path("select", nation)
    if recording.is_file():
        return recording
    return None


async def _replay_stream(path: Optional[Path], nation: str) -> AsyncIterator[str]:
    if path is None:
        yield _sse(
            {
                "type": "error",
                "message": (
                    f"No replay available for {nation}: neither "
                    f"fixtures/replay_{nation.lower()}.jsonl nor a recorded live "
                    "session exists yet. Run /api/committee/select/stream once."
                ),
            }
        )
        yield _sse({"type": "done"})
        return
    try:
        with path.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    continue  # skip malformed fixture lines rather than dying
                yield _sse(event)
                await asyncio.sleep(random.uniform(0.08, 0.25))
    except Exception as exc:
        logger.exception("Replay stream failed for %s", path)
        yield _sse({"type": "error", "message": f"Replay failed: {exc}"})
        yield _sse({"type": "done"})


@app.get("/api/replay/select")
async def replay_select(nation: str = Query(..., min_length=2, max_length=40)):
    nation = _normalize_nation(nation)
    return StreamingResponse(
        _replay_stream(_find_replay_file(nation), nation),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


# ---------------------------------------------------------------------------
# Routers (each agent appends its own single include line below)
# ---------------------------------------------------------------------------

from app import director  # noqa: E402  (DIRECTOR agent)

app.include_router(director.router)

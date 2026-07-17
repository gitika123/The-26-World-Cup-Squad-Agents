"""Sponsor telemetry — simple module-level counters (BACKEND agent).

Tracks how hard each sponsor integration is working so the frontend / judges
panel can show live proof of Lyzr + Qdrant + Enkrypt usage:

    {"lyzr":    {"calls": 0, "last_ms": 0},
     "qdrant":  {"searches": 0, "recommends": 0, "last_ms": 0},
     "enkrypt": {"input_checks": 0, "claims_verified": 0, "claims_flagged": 0}}

Counters are incremented at the provider/adapter call sites (llm.generate,
qdrant search/recommend, guardrails check/verify) so BOTH the committee engine
and the scout/explorer endpoints feed the same numbers. Thread-safe enough for
a demo (single-process uvicorn); a lock guards read-modify-write anyway.
"""

from __future__ import annotations

import threading

_lock = threading.Lock()

_STATS: dict[str, dict[str, int]] = {
    "lyzr": {"calls": 0, "last_ms": 0},
    "qdrant": {"searches": 0, "recommends": 0, "last_ms": 0},
    "enkrypt": {
        "input_checks": 0,
        "inputs_blocked": 0,
        "claims_verified": 0,
        "claims_flagged": 0,
        "injection_blocks": 0,
        "toxicity_blocks": 0,
        "keyword_blocks": 0,
        "pii_blocks": 0,
    },
}


def record_llm_call(elapsed_ms: float) -> None:
    with _lock:
        _STATS["lyzr"]["calls"] += 1
        _STATS["lyzr"]["last_ms"] = int(elapsed_ms)


def record_qdrant_search(elapsed_ms: float) -> None:
    with _lock:
        _STATS["qdrant"]["searches"] += 1
        _STATS["qdrant"]["last_ms"] = int(elapsed_ms)


def record_qdrant_recommend(elapsed_ms: float) -> None:
    with _lock:
        _STATS["qdrant"]["recommends"] += 1
        _STATS["qdrant"]["last_ms"] = int(elapsed_ms)


def record_input_check() -> None:
    with _lock:
        _STATS["enkrypt"]["input_checks"] += 1


def record_input_block(detectors: list[str]) -> None:
    """Record one blocked prompt and the detector categories that fired."""
    with _lock:
        _STATS["enkrypt"]["inputs_blocked"] += 1
        for detector in set(detectors):
            key = f"{detector}_blocks"
            if key in _STATS["enkrypt"]:
                _STATS["enkrypt"][key] += 1


def record_claims(verified: int, flagged: int) -> None:
    with _lock:
        _STATS["enkrypt"]["claims_verified"] += int(verified)
        _STATS["enkrypt"]["claims_flagged"] += int(flagged)


def snapshot() -> dict:
    """Deep-ish copy safe to serialize."""
    with _lock:
        return {k: dict(v) for k, v in _STATS.items()}

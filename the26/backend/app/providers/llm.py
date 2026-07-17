"""LLM providers — CONTRACTS.md §4.

    class LLMProvider(Protocol):
        async def generate(self, persona: str, prompt: str) -> str

* MockLLM (default, keyless): returns "" so the CommitteeEngine falls back to its
  built-in persona template generator.
* LyzrLLM: activates only when LLM_PROVIDER=lyzr. Posts to the Lyzr Agent Studio
  inference endpoint. Raises a clear error at construction if keys are unset.
"""

from __future__ import annotations

import logging
import time
import uuid
from typing import Protocol, runtime_checkable

from app import config, telemetry

logger = logging.getLogger("the26.llm")


@runtime_checkable
class LLMProvider(Protocol):
    async def generate(self, persona: str, prompt: str) -> str:  # pragma: no cover
        ...


class MockLLM:
    """Keyless default. Returns '' — the committee engine detects the empty
    string and uses its own template-based argument generator instead."""

    name = "mock"

    async def generate(self, persona: str, prompt: str) -> str:
        telemetry.record_llm_call(0)
        return ""


class LyzrLLM:
    """Lyzr Agent Studio chat inference (https://agent-prod.studio.lyzr.ai).

    Env: LYZR_API_KEY (auth), LYZR_AGENT_ID (the committee agent to run).
    Only constructed when LLM_PROVIDER=lyzr, so the keyless path never touches it.
    """

    name = "lyzr"

    def __init__(self) -> None:
        if not config.LYZR_API_KEY or not config.LYZR_AGENT_ID:
            raise RuntimeError(
                "LLM_PROVIDER=lyzr requires LYZR_API_KEY and LYZR_AGENT_ID env vars. "
                "Unset LLM_PROVIDER (or set LLM_PROVIDER=mock) to run keyless."
            )
        self._session_id = f"the26-{uuid.uuid4().hex[:12]}"

    async def generate(self, persona: str, prompt: str) -> str:
        import httpx

        payload = {
            "user_id": "the26-backend",
            "agent_id": config.LYZR_AGENT_ID,
            "session_id": f"{self._session_id}-{persona}",
            "message": f"[persona:{persona}]\n{prompt}",
        }
        headers = {
            "Content-Type": "application/json",
            "x-api-key": config.LYZR_API_KEY,
        }
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(
                    config.LYZR_API_URL, json=payload, headers=headers
                )
                resp.raise_for_status()
                data = resp.json()
                # Lyzr returns {"response": "..."} (sometimes nested under "message")
                return str(
                    data.get("response") or data.get("message") or ""
                ).strip()
        except Exception as exc:
            logger.warning("Lyzr inference failed, falling back to templates: %s", exc)
            return ""  # engine falls back to templates — demo never dies
        finally:
            telemetry.record_llm_call((time.perf_counter() - started) * 1000.0)


def get_llm() -> LLMProvider:
    """Provider factory per env contract (default: mock)."""
    if config.LLM_PROVIDER == "lyzr":
        return LyzrLLM()
    return MockLLM()

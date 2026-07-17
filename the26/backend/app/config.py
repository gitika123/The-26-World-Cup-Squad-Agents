"""Environment-driven configuration for The 26 backend.

Defaults are fully keyless per CONTRACTS.md ("Runtime modes"):
  LLM_PROVIDER=mock, GUARDRAILS_PROVIDER=mock, QDRANT_MODE=local (embedded).
Nothing here requires an API key to run.
"""

from __future__ import annotations

import os
from pathlib import Path

# ---------------------------------------------------------------------------
# Paths (resolved relative to this file so cwd never matters)
# ---------------------------------------------------------------------------
BACKEND_DIR: Path = Path(__file__).resolve().parents[1]          # .../the26/backend
THE26_DIR: Path = BACKEND_DIR.parent                              # .../the26


def _load_dotenv(path: Path) -> None:
    """Minimal .env loader (stdlib only). Real env vars always win."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv(THE26_DIR / ".env")

QDRANT_LOCAL_PATH: Path = Path(
    os.getenv("QDRANT_LOCAL_PATH", str(BACKEND_DIR / "qdrant_local"))
)
RECORDINGS_DIR: Path = BACKEND_DIR / "recordings"
FIXTURES_DIR: Path = THE26_DIR / "fixtures"

# ---------------------------------------------------------------------------
# Provider selection (env-driven, keyless defaults)
# ---------------------------------------------------------------------------
LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "mock").strip().lower()
GUARDRAILS_PROVIDER: str = os.getenv("GUARDRAILS_PROVIDER", "mock").strip().lower()
QDRANT_MODE: str = os.getenv("QDRANT_MODE", "local").strip().lower()

# ---------------------------------------------------------------------------
# Cloud / SaaS credentials (only used when the matching provider is selected)
# ---------------------------------------------------------------------------
QDRANT_URL: str = os.getenv("QDRANT_URL", "")
QDRANT_API_KEY: str = os.getenv("QDRANT_API_KEY", "")

LYZR_API_KEY: str = os.getenv("LYZR_API_KEY", "")
LYZR_AGENT_ID: str = os.getenv("LYZR_AGENT_ID", "")
LYZR_API_URL: str = os.getenv(
    "LYZR_API_URL", "https://agent-prod.studio.lyzr.ai/v3/inference/chat/"
)

ENKRYPTAI_API_KEY: str = os.getenv("ENKRYPTAI_API_KEY", "")
ENKRYPT_API_URL: str = os.getenv(
    "ENKRYPT_API_URL", "https://api.enkryptai.com/guardrails/detect"
)

# ---------------------------------------------------------------------------
# Voice (VOICE agent) — Deepgram Aura-2 TTS + Nova-3 STT (keyless default: off)
# ---------------------------------------------------------------------------
VOICE_PROVIDER: str = os.getenv("VOICE_PROVIDER", "none").strip().lower()
DEEPGRAM_API_KEY: str = os.getenv("DEEPGRAM_API_KEY", "")
DEEPGRAM_TTS_URL: str = os.getenv("DEEPGRAM_TTS_URL", "https://api.deepgram.com/v1/speak")
DEEPGRAM_STT_URL: str = os.getenv("DEEPGRAM_STT_URL", "https://api.deepgram.com/v1/listen")
DEEPGRAM_STT_MODEL: str = os.getenv("DEEPGRAM_STT_MODEL", "nova-3")

# ---------------------------------------------------------------------------
# Misc
# ---------------------------------------------------------------------------
QDRANT_COLLECTION: str = os.getenv("QDRANT_COLLECTION", "players")
CORS_ORIGINS: list[str] = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

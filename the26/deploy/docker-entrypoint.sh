#!/bin/sh
# The 26 — backend container entrypoint.
# Self-sufficient & keyless by default: when running with embedded local Qdrant
# (QDRANT_MODE != cloud) and no seeded store is present, (re)build the synthetic
# dataset and ingest it before serving. No API keys required for any of this.
set -e

PORT="${PORT:-8080}"
QDRANT_MODE="${QDRANT_MODE:-local}"
QDRANT_LOCAL_PATH="${QDRANT_LOCAL_PATH:-/app/backend/qdrant_local}"

if [ "$QDRANT_MODE" != "cloud" ]; then
    if [ ! -f "$QDRANT_LOCAL_PATH/meta.json" ]; then
        echo "[entrypoint] Embedded Qdrant store not found at $QDRANT_LOCAL_PATH — seeding..."
        if [ ! -f /app/data/players.json ]; then
            echo "[entrypoint] players.json missing — generating synthetic dataset (seeded, deterministic)"
            (cd /app/data && python generate_dataset.py)
        fi
        (cd /app/data && python ingest.py)
        echo "[entrypoint] Seed complete."
    else
        echo "[entrypoint] Embedded Qdrant store found — skipping ingest."
    fi
else
    echo "[entrypoint] QDRANT_MODE=cloud — expecting a pre-ingested cluster at QDRANT_URL."
fi

echo "[entrypoint] Starting uvicorn on :$PORT (LLM_PROVIDER=${LLM_PROVIDER:-mock}, GUARDRAILS_PROVIDER=${GUARDRAILS_PROVIDER:-mock}, QDRANT_MODE=$QDRANT_MODE)"
cd /app/backend
exec uvicorn app.main:app --host 0.0.0.0 --port "$PORT" --proxy-headers

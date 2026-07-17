#!/usr/bin/env bash
# =============================================================================
# The 26 — one-shot dev launcher (macOS / Linux)
# Starts the FastAPI backend (port 8080) in the background, then the Vite
# frontend (port 5173) in the foreground. Fully keyless — no .env needed.
#
# FIRST RUN setup (once):
#   (cd backend  && pip install -r requirements.txt)
#   (cd frontend && npm install)
#   python data/generate_dataset.py     # build synthetic players.json
#   python data/ingest.py               # load embedded local Qdrant (no key)
#
# If the backend is down, the frontend auto-falls back to the bundled replay
# fixture — the demo can never break. Force it with http://localhost:5173/?replay=1
# =============================================================================
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"

# Backend — background; killed when this script exits
(cd "$ROOT/backend" && python -m uvicorn app.main:app --port 8080) &
BACKEND_PID=$!
trap 'kill $BACKEND_PID 2>/dev/null' EXIT

# Frontend — foreground (Ctrl+C to stop everything)
cd "$ROOT/frontend"
npm run dev

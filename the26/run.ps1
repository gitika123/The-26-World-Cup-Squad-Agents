# =============================================================================
# The 26 — one-shot dev launcher (Windows PowerShell)
# Starts the FastAPI backend (port 8080) in a new window, then the Vite
# frontend (port 5173) in this one. Fully keyless — no .env needed.
#
# FIRST RUN setup (once):
#   cd backend;  pip install -r requirements.txt
#   cd frontend; npm install
#   python data/generate_dataset.py     # build synthetic players.json
#   python data/ingest.py               # load embedded local Qdrant (no key)
#
# If the backend is down, the frontend auto-falls back to the bundled replay
# fixture — the demo can never break. Force it with http://localhost:5173/?replay=1
# =============================================================================
$root = $PSScriptRoot

# Backend — separate window so logs stay visible
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "cd '$root\backend'; python -m uvicorn app.main:app --port 8080"
)

# Frontend — foreground (Ctrl+C to stop)
Set-Location "$root\frontend"
npm run dev

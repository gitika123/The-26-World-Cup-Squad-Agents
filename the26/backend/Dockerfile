# =============================================================================
# The 26 — backend image (FastAPI + committee engine + embedded Qdrant)
#
# BUILD CONTEXT MUST BE the26/ (not the26/backend/) because app/config.py
# resolves sibling dirs relative to the source tree:
#     /app/backend/app/config.py  →  BACKEND_DIR=/app/backend, THE26_DIR=/app
#     FIXTURES_DIR=/app/fixtures, data at /app/data, qdrant at /app/backend/qdrant_local
#
#   docker build -f backend/Dockerfile -t the26-backend .        (from the26/)
#
# Fully keyless by default: the entrypoint seeds the embedded Qdrant store on
# first boot (generate_dataset.py + ingest.py) when QDRANT_MODE != cloud.
# =============================================================================
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8080

WORKDIR /app

# curl for container healthchecks (compose / Render)
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Dependencies first (best layer caching). data/requirements.txt is a subset
# (qdrant-client) of backend requirements, installed for completeness.
COPY backend/requirements.txt /app/backend/requirements.txt
COPY data/requirements.txt /app/data/requirements.txt
RUN pip install -r /app/backend/requirements.txt -r /app/data/requirements.txt

# Source layout mirrors the repo so all relative paths in config.py resolve.
# .dockerignore excludes .env, qdrant_local/, recordings/, __pycache__/.
COPY backend/app /app/backend/app
COPY data /app/data
COPY fixtures /app/fixtures
COPY deploy/docker-entrypoint.sh /app/docker-entrypoint.sh

# Normalize line endings (repo may be checked out with CRLF on Windows).
RUN sed -i 's/\r$//' /app/docker-entrypoint.sh && chmod +x /app/docker-entrypoint.sh

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
    CMD curl -fsS "http://localhost:${PORT}/api/health" || exit 1

ENTRYPOINT ["/app/docker-entrypoint.sh"]

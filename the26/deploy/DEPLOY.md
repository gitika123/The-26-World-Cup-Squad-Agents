# Deploying The 26

Three supported paths, fastest first. The app is **keyless-first**: every path below works with
zero API keys (mock LLM committee, real local citation verification, embedded Qdrant seeded
inside the container on first boot). Keys only *upgrade* providers — they are never required.

> **Never commit keys.** All secrets live in `the26/.env` (git-ignored, docker-ignored) locally
> or in the Render dashboard (`sync: false` vars) in the cloud.

---

## Path A — Render Blueprint (primary, ~10 min)

1. Copy the blueprint to the repo root and push (Render only auto-discovers root `render.yaml`):
   ```powershell
   Copy-Item the26\deploy\render.yaml render.yaml
   git add render.yaml; git commit -m "Render blueprint"; git push
   ```
2. Render dashboard → **New → Blueprint** → pick this repo → Render reads `render.yaml` and
   proposes two services:
   - **the26-backend** — Docker web service (`the26/backend/Dockerfile`, context `the26/`),
     health check `/api/health`.
   - **the26-frontend** — static site (`cd the26/frontend && npm ci && npm run build`, publishes
     `dist/`), with a `/api/*` rewrite to `https://the26-backend.onrender.com/api/*`.
3. When prompted for the `sync: false` env vars, either **leave them blank** (keyless demo:
   also flip `LLM_PROVIDER`/`GUARDRAILS_PROVIDER` to `mock` and `QDRANT_MODE` to `local`) or
   paste real values:
   | Var | Value |
   |---|---|
   | `LYZR_API_KEY` | Lyzr Studio key |
   | `LYZR_AGENT_ID` | `6a59b83bce10632e6b2f3317` (the26 committee-voice agent) |
   | `ENKRYPTAI_API_KEY` | Enkrypt AI key |
   | `QDRANT_URL` / `QDRANT_API_KEY` | Qdrant Cloud cluster |
4. If using `QDRANT_MODE=cloud`, ingest once from your machine (the cluster is shared state,
   the container does not re-ingest cloud):
   ```powershell
   $env:QDRANT_MODE="cloud"; $env:QDRANT_URL="https://xxx.cloud.qdrant.io"; $env:QDRANT_API_KEY="..."
   cd the26\data; python ingest.py
   ```
5. Deploy. If you renamed the backend service, update the rewrite `destination` in the frontend
   service routes to match its actual `onrender.com` host.

### Path A′ — manual Render setup (no blueprint)

1. **New → Web Service** → repo → Runtime **Docker** → Dockerfile path `the26/backend/Dockerfile`,
   Docker build context `the26` → health check path `/api/health` → add the env vars from the
   table above (or none for keyless).
2. **New → Static Site** → repo → build command `cd the26/frontend && npm ci && npm run build`,
   publish directory `the26/frontend/dist`.
3. Static site → **Redirects/Rewrites** → add rule: source `/api/*`, destination
   `https://<your-backend>.onrender.com/api/*`, action **Rewrite**; plus SPA fallback `/*` →
   `/index.html` (Rewrite).

---

> **Verified 2026-07-16 (Docker 27.3.1, Windows):** backend image built from `the26/` context,
> run fully keyless (`docker run -p 18080:8080 the26-backend`) — entrypoint auto-seeded the
> embedded Qdrant (140 players), `/api/health` returned
> `{"status":"ok","providers":{"llm":"mock","guardrails":"mock","qdrant":"local"},"committee_available":true}`,
> `/api/nations` returned all 12 nations, and `/api/committee/select/stream?nation=USA` streamed
> SSE events immediately. Frontend image also built and verified: with `-e PORT=8081
> -e BACKEND_URL=...` nginx rendered `listen 8081` + the right `proxy_pass`, served the SPA
> (200), and proxied `/api/health` and a live SSE replay stream end-to-end.

## Path B — docker compose (any Docker host, ~3 min)

```powershell
cd the26
docker compose up --build
```

- Frontend: http://localhost:5173 — backend: http://localhost:8080/api/health
- First boot seeds the embedded Qdrant store inside the backend container (watch the
  `[entrypoint] ... seeding` log line); it persists in the `qdrant_local` named volume.
- Keys: put them in `the26/.env` (same file the local dev flow uses) — compose passes it through
  to the backend only. No `.env` at all is also fine.

## Path C — raw Docker (single containers)

```powershell
cd the26
docker build -f backend/Dockerfile -t the26-backend .
docker run --rm -p 8080:8080 the26-backend                       # keyless
# with keys: docker run --rm -p 8080:8080 --env-file .env the26-backend

cd frontend
docker build -t the26-frontend .
docker run --rm -p 5173:80 -e BACKEND_URL=http://host.docker.internal:8080 the26-frontend
```

`BACKEND_URL` is scheme://host[:port] with **no trailing slash and no path** — nginx forwards
the original `/api/...` URI to it (SSE-safe: buffering off, 1h read timeout). The frontend
container also honors `$PORT` (defaults to 80), so PaaS hosts that inject a port
(Railway, Cloud Run, ...) work without changes.

---

## Smoke-test checklist (run after ANY deploy)

Replace `$BASE` with the deployed origin (frontend origin works for all of these thanks to the
`/api` rewrite/proxy; the backend origin works too).

1. **Health** — providers reflect your env (`mock/mock/local` keyless, `lyzr/enkrypt/cloud` keyed):
   ```powershell
   curl.exe -s "$BASE/api/health"
   # {"status":"ok","providers":{"llm":"...","guardrails":"...","qdrant":"..."},"committee_available":true}
   ```
2. **Nations** — 12 nations, USA + England `curated:true`:
   ```powershell
   curl.exe -s "$BASE/api/nations"
   ```
3. **Committee stream** — first SSE events arrive within a few seconds (`phase: convening`,
   `step_start`, player fills). Ctrl+C after the first screenful:
   ```powershell
   curl.exe -N -s "$BASE/api/committee/select/stream?nation=USA"
   ```
4. **Scout stream** — free-text scouting query streams its guardrail check, Qdrant search and
   dossier events:
   ```powershell
   curl.exe -N -s "$BASE/api/scout/stream?q=high+pressing+midfielder+under+25"
   ```
5. **Replay safety net** — recorded session streams even if the engine were broken:
   ```powershell
   curl.exe -N -s "$BASE/api/replay/select?nation=USA"
   ```
6. **UI** — open the frontend, pick **USA**, watch the board fill; toggle the Judges Panel;
   confirm ✅ citation badges render on arguments.

| Symptom | Fix |
|---|---|
| `/api/health` shows `"qdrant":"cloud"` but streams error | Cloud cluster not ingested — run step A.4 |
| SSE connects then stalls behind a proxy | Ensure the proxy has `proxy_buffering off` (our nginx template already does) |
| Frontend loads, `/api` 404s | Rewrite rule missing/wrong backend host (Path A step 5 / A′ step 3) |
| Render free instance cold-starts mid-demo | Hit `/api/health` a minute before judging, or use `plan: starter` |

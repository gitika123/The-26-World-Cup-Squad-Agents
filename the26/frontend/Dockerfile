# =============================================================================
# The 26 — frontend image (Vite build → nginx static + /api reverse proxy)
#
#   docker build -t the26-frontend .        (from the26/frontend/)
#
# Runtime config: set BACKEND_URL (scheme://host[:port], no trailing slash) —
# the official nginx image envsubst hook renders nginx.conf.template with it
# at container start, so one image works against any backend.
# =============================================================================

# ---- Stage 1: build the SPA -------------------------------------------------
# Vite 8 / TS 6 need Node >= 20.19 — use current LTS.
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- Stage 2: serve with nginx ----------------------------------------------
FROM nginx:alpine

# Defaults for docker-compose; override per environment. PaaS hosts that
# inject $PORT (Railway, Cloud Run, ...) override the listen port automatically.
ENV BACKEND_URL=http://backend:8080 \
    PORT=80

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf.template /etc/nginx/templates/default.conf.template

EXPOSE 80

# Shell-form CMD so ${PORT} expands at runtime.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null "http://localhost:${PORT}/" || exit 1

# syntax=docker/dockerfile:1
# Imágenes de la app (ver docker-compose.yml):
#   web: Caddy, sirve el frontend ya compilado y reenvía /api al backend.
#   api: backend Express (voz en tiempo real).

FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/

# ---------- Frontend ----------
FROM base AS compilar-web
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --filter frontend
COPY frontend frontend
# Las variables VITE_ quedan dentro del código del navegador: solo valores públicos.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_DEMO=no
# VITE_API_URL=/: la API se pide al mismo sitio (/api/...) y Caddy la reenvía al backend.
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY \
    VITE_DEMO=$VITE_DEMO \
    VITE_API_URL=/
RUN if [ -z "$VITE_SUPABASE_URL" ] || [ -z "$VITE_SUPABASE_ANON_KEY" ]; then \
      echo "Faltan SUPABASE_URL y SUPABASE_ANON_KEY en el archivo .env" >&2; exit 1; \
    fi
RUN pnpm --filter frontend build

FROM caddy:2.10-alpine AS web
COPY despliegue/Caddyfile /etc/caddy/Caddyfile
COPY --from=compilar-web /app/frontend/dist /srv

# ---------- Backend ----------
FROM base AS api
ENV NODE_ENV=production
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod --filter backend
COPY backend backend
WORKDIR /app/backend
# Pocket-TTS corre en su propio contenedor (servicio «voz»): el backend no lo levanta.
ENV PORT=3000 \
    POCKET_TTS_URL=http://voz:8000 \
    POCKET_TTS_COMANDO=no \
    VOZ_CACHE=/datos/cache-voz
EXPOSE 3000
CMD ["node", "src/server.ts"]

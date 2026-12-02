#!/bin/sh
# Inicia Leer para Todos con Docker (Linux / macOS).
set -e
cd "$(dirname "$0")"

if ! docker version >/dev/null 2>&1; then
  echo "Docker no está corriendo. Inícialo y vuelve a ejecutar este archivo." >&2
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Se creó .env: completa SUPABASE_ANON_KEY y vuelve a ejecutar este archivo."
  exit 1
fi

perfil=""
grep -qE '^CLOUDFLARE_TUNNEL_TOKEN=.+' .env && perfil="--profile tunel"

docker compose $perfil up -d --build
echo
echo "Listo: http://localhost  (desde otros equipos: http://<IP de este equipo>)"

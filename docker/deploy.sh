#!/usr/bin/env bash
# Deploy / update stack production di VPS.
#
#   bash docker/deploy.sh             # build + migration + rolling update
#   WITH_DB=1 bash docker/deploy.sh   # kalau Postgres ikut di compose (profile db)
#
# Sama hasilnya dengan `docker compose -f docker-compose.prod.yml up -d --build`
# (migration juga otomatis di sana), tapi urutannya dibuat supaya selalu ada
# minimal satu instance yang melayani: migration dulu (deploy berhenti kalau
# gagal, versi lama tetap jalan), lalu `app` ditunggu sehat, baru replika.
set -euo pipefail

cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f docker-compose.prod.yml)
if [ "${WITH_DB:-0}" = "1" ]; then
  COMPOSE+=(--profile db)
fi

if [ ! -f .env ]; then
  echo "File .env tidak ada. Salin dari .env.example lalu isi." >&2
  exit 1
fi

echo "==> Build image"
"${COMPOSE[@]}" build app

if [ "${WITH_DB:-0}" = "1" ]; then
  echo "==> Pastikan Postgres jalan"
  "${COMPOSE[@]}" up -d --wait postgres
fi

echo "==> Migration"
if ! "${COMPOSE[@]}" run --rm --no-deps migrate; then
  echo "Migration GAGAL. Container lama tidak diganti, versi sebelumnya tetap jalan." >&2
  exit 1
fi

echo "==> Update service app (cron + sync skema)"
"${COMPOSE[@]}" up -d --no-deps --wait --wait-timeout 180 app

echo "==> Update replika"
"${COMPOSE[@]}" up -d --no-deps --wait --wait-timeout 180 app-replica

echo "==> nginx"
"${COMPOSE[@]}" up -d --no-deps --wait nginx

echo "==> Cek health lewat nginx"
PORT="$(grep -E '^HTTP_PORT=' .env | cut -d= -f2 || true)"
# nginx container hanya listen di HTTP_BIND (mis. IP internal untuk gateway
# di server lain), jadi health check harus ke alamat yang sama.
HOST="$(grep -E '^HTTP_BIND=' .env | cut -d= -f2 || true)"
if [ -z "$HOST" ] || [ "$HOST" = "0.0.0.0" ]; then
  HOST=127.0.0.1
fi
for i in $(seq 1 12); do
  if curl -fsS "http://${HOST}:${PORT:-3069}/healthz" >/dev/null; then
    echo "OK — stack sehat."
    "${COMPOSE[@]}" ps
    docker image prune -f >/dev/null || true
    exit 0
  fi
  sleep 5
done

echo "Health check gagal. Cek: ${COMPOSE[*]} logs --tail=200 app" >&2
exit 1

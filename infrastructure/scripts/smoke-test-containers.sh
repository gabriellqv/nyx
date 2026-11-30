#!/usr/bin/env bash
# Builds the production images, starts the production Compose stack with throwaway secrets,
# and checks that migrations run, the API becomes ready, the outbox worker is running, and the
# web console serves pages.
set -euo pipefail

PROJECT="nyx-smoke-${RANDOM}"
API_PORT="${API_PORT:-13000}"
WEB_PORT="${WEB_PORT:-13001}"
COMPOSE=(docker compose -p "${PROJECT}" -f docker-compose.prod.yml)

export API_PORT WEB_PORT
export POSTGRES_USER=nyx_smoke
export POSTGRES_DB=nyx_smoke
export POSTGRES_PASSWORD="$(openssl rand -hex 16)"
export DATABASE_URL="postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}?schema=public"
export JWT_SECRET="$(openssl rand -hex 32)"
export WEBHOOK_SECRET_ENCRYPTION_KEY="$(openssl rand -hex 32)"
export CARD_VERIFICATION_KEY="$(openssl rand -hex 32)"
export CORS_ORIGIN="http://localhost:${WEB_PORT}"
export NEXT_PUBLIC_API_URL="http://localhost:${API_PORT}"

cleanup() {
  status=$?
  if [ "${status}" -ne 0 ]; then
    "${COMPOSE[@]}" ps -a || true
    "${COMPOSE[@]}" logs --no-color --tail 80 migrate api worker web || true
  fi
  "${COMPOSE[@]}" down -v --remove-orphans --rmi local >/dev/null 2>&1 || true
  exit "${status}"
}
trap cleanup EXIT

wait_for() {
  local description="$1" url="$2" expected="$3"
  for _ in $(seq 1 60); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "${url}" || true)
    if [ "${code}" = "${expected}" ]; then
      echo "ok: ${description} (${code})"
      return 0
    fi
    sleep 2
  done
  echo "failed: ${description} returned ${code:-no response}, expected ${expected}" >&2
  return 1
}

"${COMPOSE[@]}" up --build --detach --wait

migrate_exit=$(docker inspect --format '{{.State.ExitCode}}' "$("${COMPOSE[@]}" ps -a -q migrate)")
if [ "${migrate_exit}" != "0" ]; then
  echo "failed: migrate exited with ${migrate_exit}" >&2
  exit 1
fi
echo "ok: migrations applied"

wait_for "API readiness" "http://localhost:${API_PORT}/health/ready" 200
wait_for "anonymous access is rejected" "http://localhost:${API_PORT}/accounts" 401
wait_for "web console" "http://localhost:${WEB_PORT}/" 200

if ! curl -s "http://localhost:${WEB_PORT}/" | grep -q '_next/static'; then
  echo "failed: web console did not render the application shell" >&2
  exit 1
fi

if "${COMPOSE[@]}" exec -T web sh -c "grep -rqs 'http://localhost:${API_PORT}' apps/web/.next/static"; then
  echo "ok: web bundle targets the configured API address"
else
  echo "failed: web bundle does not contain NEXT_PUBLIC_API_URL" >&2
  exit 1
fi

worker_started=false
for _ in $(seq 1 30); do
  worker_running=$(docker inspect --format '{{.State.Running}}' "$("${COMPOSE[@]}" ps -a -q worker)")
  if [ "${worker_running}" != "true" ]; then
    echo "failed: outbox worker container is not running" >&2
    exit 1
  fi
  # Captured first: with pipefail, grep -q closing the pipe early would fail the whole pipeline.
  worker_logs=$("${COMPOSE[@]}" logs --no-color worker)
  if grep -q 'Outbox worker started' <<<"${worker_logs}"; then
    worker_started=true
    break
  fi
  sleep 2
done
if [ "${worker_started}" != "true" ]; then
  echo "failed: outbox worker did not log its start" >&2
  exit 1
fi
echo "ok: outbox worker is running"

if "${COMPOSE[@]}" exec -T api sh -c 'test ! -e .env && test ! -d dist/testing && test -z "$(find dist -name "*.spec.js")"'; then
  echo "ok: API image contains no environment files or test code"
else
  echo "failed: API image contains environment files or test code" >&2
  exit 1
fi

if "${COMPOSE[@]}" exec -T api sh -c 'test "$(id -u)" != "0"'; then
  echo "ok: API runs as a non-root user"
else
  echo "failed: API runs as root" >&2
  exit 1
fi

echo "Container smoke test passed."

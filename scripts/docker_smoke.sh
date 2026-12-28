#!/usr/bin/env bash
# Checks the Docker setup: both ports answer, the database survives a restart, and
# config/offers.yaml can be edited without a rebuild.
# Uses its own project, ports and copy of config/, and deletes them at the end.
set -euo pipefail
cd "$(dirname "$0")/.."

export COMPOSE_PROJECT_NAME="${SMOKE_PROJECT:-stayfinder-smoke}"
export APP_PORT="${SMOKE_APP_PORT:-3100}"
export FAKE_PORT="${SMOKE_FAKE_PORT:-4100}"
export CONFIG_DIR="./data/smoke-config"

finish() {
  status=$?
  [ "$status" -eq 0 ] || docker compose logs || true
  docker compose down --volumes || true
  rm -rf "$CONFIG_DIR"
  exit "$status"
}
trap finish EXIT

in_app() { docker compose exec -T -e PYTHONPATH=backend app python -c "$1"; }

start() { docker compose up --detach --wait --wait-timeout 90; }

check_limit() {
  # On a Mac, the file can look missing or empty to the container for a moment
  # after a save, so a failed read is retried.
  for _ in $(seq 10); do
    limit=$(in_app "
from pathlib import Path
from app.offers.config import load_offers_file
print(load_offers_file(Path('config/offers.yaml')).offers[0].limits.max_per_user_per_day)" || true)
    [ "$limit" = "$1" ] && return
    sleep 1
  done
  echo "Expected the container to see limit $1, but it sees $limit"
  return 1
}

check_booking() {
  in_app "
import sqlite3
rows = sqlite3.connect('/data/app.db').execute('SELECT order_id FROM bookings').fetchall()
assert rows == [('smoke',)], rows"
}

rm -rf "$CONFIG_DIR"
mkdir -p "$CONFIG_DIR"
cp config/offers.yaml "$CONFIG_DIR/"

docker compose build
start

echo "== Pages"
for path in / /vendors/staybook /vendors/agodo /vendors/tripnest /admin /assets/chat.js; do
  curl --fail --silent --show-error --output /dev/null "http://localhost:$APP_PORT$path"
done
curl --fail --silent --show-error --output /dev/null \
  "http://localhost:$FAKE_PORT/search?dest=Rome&checkin=2027-01-08&checkout=2027-01-10&adults=2&aff=AFF-7731&subid=smoke"

echo "== Offers file: edited in place, then replaced"
sed 's/max_per_user_per_day: 20/max_per_user_per_day: 7/' config/offers.yaml >"$CONFIG_DIR/offers.yaml"
check_limit 7
sed 's/max_per_user_per_day: 20/max_per_user_per_day: 8/' config/offers.yaml >"$CONFIG_DIR/new.yaml"
mv "$CONFIG_DIR/new.yaml" "$CONFIG_DIR/offers.yaml"
check_limit 8

echo "== Database: after a restart, then after removing the container"
in_app "
import asyncio
from pathlib import Path
from app.db import Database
asyncio.run(Database(Path('/data/app.db')).write(lambda conn: conn.execute('''
    INSERT INTO bookings (partner, order_id, subid, amount, currency, received_at)
    VALUES ('stayfinder', 'smoke', 'sub', '412.50', 'EUR', '2026-12-28T00:00:00.000000Z')''').rowcount))"
docker compose restart
start
check_booking
docker compose down
start
check_booking

echo "== Clean stop"
container=$(docker compose ps --quiet app)
docker compose stop
code=$(docker inspect --format '{{.State.ExitCode}}' "$container")
[ "$code" = 0 ] || { echo "Expected exit code 0, got $code"; exit 1; }

echo "Docker checks passed"

#!/usr/bin/env bash
# Checks the app in Docker: the pages and the full flow from offer to booking, edits to
# config/offers.yaml without a restart, saved data after a restart, a clean stop, and the
# error for an invalid offers file.
# Needs python3. Uses its own project, ports and copy of config/, and deletes them at the end.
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

start() { docker compose up --detach --wait --wait-timeout 90; }

get() { curl --fail --silent --show-error "http://localhost:$APP_PORT$1"; }

wait_for_site_rules() {
  # The app reads the file again at most every 10 seconds.
  for _ in $(seq 30); do
    rules=$(get /api/site-rules)
    case "$rules" in $1) return ;; esac
    sleep 1
  done
  echo "Expected site rules like $1, but the running app has $rules"
  return 1
}

check_data_kept() {
  [ "$(get /api/admin/overview)" = "$data" ] || { echo "The saved data changed after $1"; return 1; }
}

rm -rf "$CONFIG_DIR"
mkdir -p "$CONFIG_DIR"
cp config/offers.yaml "$CONFIG_DIR/"

docker compose build
start

echo "== Pages"
for path in / /admin /assets/main.js /assets/admin.js; do
  get "$path" >/dev/null
done

echo "== Full flow, with the real offers file"
python3 scripts/end_to_end.py "http://localhost:$APP_PORT" "http://localhost:$FAKE_PORT"

echo "== Offers file: edited in place, then replaced, without a restart"
sed '/^      sites:/,/enabled:/ s/enabled: true/enabled: false/' config/offers.yaml >"$CONFIG_DIR/offers.yaml"
wait_for_site_rules '{"offers":\[\]}'
cp config/offers.yaml "$CONFIG_DIR/new.yaml"
mv "$CONFIG_DIR/new.yaml" "$CONFIG_DIR/offers.yaml"
wait_for_site_rules '*staybook.example*'

echo "== Saved data: after a restart, then after removing the container"
data=$(get /api/admin/overview)
docker compose restart
start
check_data_kept "a restart"
docker compose down
start
check_data_kept "removing the container"

echo "== Clean stop"
container=$(docker compose ps --quiet app)
docker compose stop
code=$(docker inspect --format '{{.State.ExitCode}}' "$container")
[ "$code" = 0 ] || { echo "Expected exit code 0, got $code"; exit 1; }

echo "== Invalid offers file at startup: one clear message"
sed 's/share_of_users: 100/share_of_users: 150/' config/offers.yaml >"$CONFIG_DIR/offers.yaml"
code=0
output=$(docker compose run --rm app 2>&1) || code=$?
echo "$output"
[ "$code" = 1 ] || { echo "Expected exit code 1, got $code"; exit 1; }
if [[ "$output" != *"Can't start: config/offers.yaml: offers.0.limits.share_of_users: "* ]] ||
  [[ "$output" == *Traceback* ]]; then
  echo "Expected one message naming the file and the problem, without a traceback"
  exit 1
fi

echo "Docker checks passed"

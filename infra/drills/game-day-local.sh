#!/usr/bin/env bash
# Local game day (#34): two fault injections against a real Postgres + the built API, under steady traffic.
#   E1  Postgres hard crash (pg_ctl stop -m immediate) for 20 s, then restart.
#   E2  API process SIGKILL, restarted after 10 s (what a k8s liveness restart does).
# After each experiment every checkout Idempotency-Key is replayed to prove no duplicate orders.
#
# Requires: PG_BIN (dir with pg_ctl/psql), PGDATA, a migrated+seeded DB on PGPORT, apps/api built (pnpm --filter @silteme/api build).
#   PG_BIN=... PGDATA=... PGPORT=5433 OUT=docs/infra/evidence bash infra/drills/game-day-local.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
: "${PG_BIN:?}" "${PGDATA:?}"
PGPORT="${PGPORT:-5433}"
API_PORT="${API_PORT:-4300}"
OUT="${OUT:-$ROOT/docs/infra/evidence}"
mkdir -p "$OUT"
DB_URL="postgres://postgres@127.0.0.1:${PGPORT}/silteme"
API="http://localhost:${API_PORT}"
psqlq() { "$PG_BIN/psql" -h 127.0.0.1 -p "$PGPORT" -U postgres -d silteme -Atc "$1"; }
ts() { date -u +%H:%M:%S; }
log() { echo "[$(ts)] $*" | tee -a "$OUT/game-day.log"; }

start_api() {
  # Started directly (no subshell) so $! is the node process itself and kill -9 hits it.
  DATABASE_URL="$DB_URL" PORT="$API_PORT" API_URL="$API" LOG_LEVEL=warn \
    RATE_LIMIT_PUBLIC_PER_MIN=1000000 RATE_LIMIT_CHECKOUT_PER_MIN=1000000 EXTERNAL_APIS_MODE=mock \
    node "$ROOT/apps/api/dist/server.js" >>"$OUT/api.log" 2>&1 &
  API_PID=$!
  for _ in $(seq 1 50); do curl -sf "$API/healthz" >/dev/null && return 0; sleep 0.2; done
  log "API did not start"; return 1
}

replay_check() { # $1 = timeline json
  node -e '
    const t = require(require("path").resolve(process.argv[1]));
    (async () => {
      let ok = 0, other = 0; // every key, including writes the client saw fail
      for (const { idempotency_key: key } of t.keys) {
        const r = await fetch(process.argv[2] + "/v1/public/checkout", { method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": key },
          body: JSON.stringify({ product_id: t.product_id, quantity: 1, payment_method: "kaspi",
            buyer: { name: "Chaos Probe", phone: "+77000000000" }, utm_source: "chaos" }) });
        (r.status === 200 || r.status === 201) ? ok++ : other++;
      }
      console.log(JSON.stringify({ replayed: t.keys.length, accepted: ok, rejected: other }));
    })();' "$1" "$API"
}

psqlq "delete from orders where utm_source = 'chaos'" >/dev/null
: >"$OUT/game-day.log"
start_api
log "API pid=$API_PID on $API"

# ── E1: database crash ───────────────────────────────────────────────────────────────────────
log "E1 start: probe 90s @20 rps"
node "$ROOT/infra/drills/chaos-probe.mjs" --api "$API" --seconds 90 --rps 20 --out "$OUT/e1-timeline.json" >"$OUT/e1-probe.txt" &
PROBE=$!
sleep 20; log "E1 inject: pg_ctl stop -m immediate"; "$PG_BIN/pg_ctl" -D "$PGDATA" stop -m immediate >/dev/null
sleep 20; log "E1 recover: pg_ctl start"; "$PG_BIN/pg_ctl" -D "$PGDATA" -l "${PG_LOG:-$OUT/pg-restart.log}" -w start >/dev/null
wait $PROBE; log "E1 probe: $(cat "$OUT/e1-probe.txt")"
log "E1 orders before replay: $(psqlq "select count(*) from orders where utm_source='chaos'")"
log "E1 replay: $(replay_check "$OUT/e1-timeline.json")"
log "E1 orders after replay: $(psqlq "select count(*) || ' rows, ' || count(distinct idempotency_key) || ' distinct keys' from orders where utm_source='chaos'")"
log "E1 api still same pid: $(kill -0 $API_PID 2>/dev/null && echo yes || echo no)"

# ── E2: API process killed ───────────────────────────────────────────────────────────────────
psqlq "delete from orders where utm_source = 'chaos'" >/dev/null
log "E2 start: probe 60s @20 rps"
node "$ROOT/infra/drills/chaos-probe.mjs" --api "$API" --seconds 60 --rps 20 --out "$OUT/e2-timeline.json" >"$OUT/e2-probe.txt" &
PROBE=$!
sleep 20; log "E2 inject: kill -9 API"; kill -9 "$API_PID" 2>/dev/null || true
sleep 10; log "E2 recover: restart API"; start_api; log "E2 API back, pid=$API_PID"
wait $PROBE; log "E2 probe: $(cat "$OUT/e2-probe.txt")"
log "E2 orders before replay: $(psqlq "select count(*) from orders where utm_source='chaos'")"
log "E2 replay: $(replay_check "$OUT/e2-timeline.json")"
log "E2 orders after replay: $(psqlq "select count(*) || ' rows, ' || count(distinct idempotency_key) || ' distinct keys' from orders where utm_source='chaos'")"

kill "$API_PID" 2>/dev/null || true
log "done"

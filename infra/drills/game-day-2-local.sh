#!/usr/bin/env bash
# Game day #2 (#65): the card-payment provider fails while buyers check out.
#   E3  Stripe answers 503 for 30 s.
#   E4  Stripe black hole: accepts the connection, never answers, for 30 s.
# The API runs with EXTERNAL_APIS_MODE=live against infra/drills/fake-stripe.mjs (STRIPE_API_BASE), so the real
# LiveStripe client, its timeout/retry/breaker policy and the checkout fallback (AC-3.6) are exercised end to end.
# Probe writes use payment_method=stripe with a 30 s client timeout, so true buyer wait time is measured.
#   PG_BIN=... PGPORT=5433 OUT=docs/infra/evidence/game-day-2-... bash infra/drills/game-day-2-local.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
: "${PG_BIN:?}"
PGPORT="${PGPORT:-5433}"
API_PORT="${API_PORT:-4300}"
STRIPE_PORT="${STRIPE_PORT:-4400}"
FAULT_AT="${FAULT_AT:-20}"
FAULT_FOR="${FAULT_FOR:-30}"
SECONDS_RUN="${SECONDS_RUN:-100}"
OUT="${OUT:-$ROOT/docs/infra/evidence/game-day-2}"
mkdir -p "$OUT"
API="http://localhost:${API_PORT}"
FAKE="http://127.0.0.1:${STRIPE_PORT}"
log() { echo "[$(date -u +%H:%M:%S)] $*" | tee -a "$OUT/game-day.log"; }

node "$ROOT/infra/drills/fake-stripe.mjs" --port "$STRIPE_PORT" >>"$OUT/fake-stripe.log" 2>&1 &
STRIPE_PID=$!
DATABASE_URL="postgres://postgres@127.0.0.1:${PGPORT}/silteme" PORT="$API_PORT" API_URL="$API" LOG_LEVEL=warn \
  RATE_LIMIT_PUBLIC_PER_MIN=1000000 RATE_LIMIT_CHECKOUT_PER_MIN=1000000 \
  EXTERNAL_APIS_MODE=live STRIPE_API_BASE="$FAKE" \
  node "$ROOT/apps/api/dist/server.js" >>"$OUT/api.log" 2>&1 &
API_PID=$!
trap 'kill $API_PID $STRIPE_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do curl -sf "$API/healthz" >/dev/null && break; sleep 0.2; done

run() { # name fault-mode
  local name="$1" mode="$2"
  curl -s -X POST "$FAKE/__fault?mode=ok" >/dev/null
  log "$name start: Stripe ok → '$mode' at t=${FAULT_AT}s for ${FAULT_FOR}s"
  node "$ROOT/infra/drills/chaos-probe.mjs" --api "$API" --seconds "$SECONDS_RUN" --rps 20 --payment stripe \
    --write-timeout 30000 --out "$OUT/$name-timeline.json" >"$OUT/$name-probe.txt" &
  local probe=$!
  sleep "$FAULT_AT"; log "$name inject: $(curl -s -X POST "$FAKE/__fault?mode=$mode")"
  sleep "$FAULT_FOR"; log "$name heal: $(curl -s -X POST "$FAKE/__fault?mode=ok")"
  wait $probe
  log "$name probe: $(cat "$OUT/$name-probe.txt")"
  log "$name stripe calls: $(curl -s "$FAKE/__stats")"
  node -e '
    const t = require(require("path").resolve(process.argv[1]));
    const bad = t.timeline.filter((b) => b.write_err > 0 || (b.write_codes["0"] ?? 0) > 0);
    const s5 = t.timeline.reduce((n, b) => n + Object.entries(b.write_codes).filter(([c]) => c >= 500).reduce((m, [, v]) => m + v, 0), 0);
    const worst = Math.max(...t.timeline.map((b) => b.write_max_ms ?? 0));
    const fb = t.timeline.reduce((n, b) => n + b.write_fallback_kaspi, 0);
    const reads = t.timeline.reduce((n, b) => n + b.read_err, 0);
    console.log(`writes with non-201: s${bad[0]?.s ?? "-"}..s${bad.at(-1)?.s ?? "-"}; 5xx=${s5}; 409 fallback→kaspi=${fb}; worst buyer wait=${worst} ms; read errors=${reads}`);
  ' "$OUT/$name-timeline.json" | while read -r l; do log "$name summary: $l"; done
  sleep 35 # let the breaker close (halfOpenAfter 30 s) before the next experiment
}

run e3 503
run e4 hang
log "API warn/error lines: $(grep -cE '"level":(40|50)' "$OUT/api.log" || true)"

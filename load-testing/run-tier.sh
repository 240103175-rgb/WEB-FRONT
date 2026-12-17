#!/usr/bin/env bash
# Run a Silteme load-test tier (1K..100K) and automatically analyze bottlenecks (#32, #33).
# Usage:
#   TIER=10K API_URL=https://api.dev.silteme.kz BASE_URL=https://dev.silteme.kz ./load-testing/run-tier.sh
#   TIER=ALL API_URL=... BASE_URL=... ./load-testing/run-tier.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TIER_ARG="${TIER:-1K}"
EXTERNAL_APIS_MODE="${EXTERNAL_APIS_MODE:-mock}"
export EXTERNAL_APIS_MODE

if ! command -v k6 >/dev/null 2>&1; then
  echo "k6 is not installed. Install from https://grafana.com/docs/k6/latest/set-up/install-k6/" >&2
  exit 1
fi

run_one() {
  local tier="$1"
  local ts
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  local out_dir="${ROOT}/load-testing/results/${tier}-${ts}"
  mkdir -p "${out_dir}"

  local sha
  sha="$(git -C "${ROOT}" rev-parse --short HEAD 2>/dev/null || echo unknown)"
  cat > "${out_dir}/metadata.json" <<EOF
{
  "tier": "${tier}",
  "timestamp_utc": "${ts}",
  "git_sha": "${sha}",
  "api_url": "${API_URL:-http://localhost:4000}",
  "base_url": "${BASE_URL:-http://localhost:3000}",
  "load_profile": "${LOAD_PROFILE:-origin}",
  "enable_browser": "${ENABLE_BROWSER:-false}",
  "external_apis_mode": "${EXTERNAL_APIS_MODE}"
}
EOF

  echo ">>> Running Silteme load test tier=${tier} -> ${out_dir}"
  TIER="${tier}" k6 run \
    --summary-export="${out_dir}/summary.json" \
    "${ROOT}/load-testing/suite.js"

  echo ">>> Running load-test-bottleneck-analyzer on ${out_dir}/summary.json"
  node "${ROOT}/.agents/skills/load-test-bottleneck-analyzer/scripts/analyze.mjs" \
    "${out_dir}/summary.json" \
    --p95-ms "${P95_SLO_MS:-300}" \
    --err 0.01 | tee "${out_dir}/analysis.txt" || true
}

if [[ "${TIER_ARG}" == "ALL" ]]; then
  for t in 1K 5K 10K 25K 50K 75K 100K; do
    run_one "${t}"
  done
else
  run_one "${TIER_ARG}"
fi

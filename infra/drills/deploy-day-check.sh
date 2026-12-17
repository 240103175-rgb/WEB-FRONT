#!/usr/bin/env bash
# Deploy-day verification: run once DNS points at the cluster. Saves every answer as evidence.
#   infra/drills/deploy-day-check.sh <apex-domain> [dev|prod]
# Checks: DNS, HTTP→HTTPS redirect, TLS cert + HSTS, web page, API health/readiness, a real public page,
# trace header propagation. Exit code = number of failed checks.
set -uo pipefail
D="${1:?usage: deploy-day-check.sh <apex-domain> [dev|prod]}"
ENV="${2:-prod}"
if [ "$ENV" = dev ]; then WEB="dev.$D"; API="api.dev.$D"; else WEB="$D"; API="api.$D"; fi
OUT="docs/infra/evidence/deploy-day-$(date -u +%Y-%m-%d)-$ENV"
mkdir -p "$OUT"
FAIL=0
check() { # name, command...
  local name="$1"; shift
  if out=$("$@" 2>&1); then echo "PASS  $name"; else echo "FAIL  $name"; FAIL=$((FAIL + 1)); fi
  printf '### %s\n%s\n\n' "$name" "$out" >>"$OUT/checks.md"
}

: >"$OUT/checks.md"
check "DNS $WEB" node -e 'require("dns").promises.lookup(process.argv[1]).then(a => console.log(a.address))' "$WEB"
check "DNS $API" node -e 'require("dns").promises.lookup(process.argv[1]).then(a => console.log(a.address))' "$API"
check "HTTP redirects to HTTPS" bash -c "c=\$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' http://$WEB/); echo \"\$c\"; [[ \$c == 30[18]\ https://* ]]"
check "TLS certificate valid" bash -c "echo | openssl s_client -servername $WEB -connect $WEB:443 2>/dev/null | openssl x509 -noout -issuer -subject -dates"
check "HSTS header" bash -c "curl -sI https://$WEB/ | tee /dev/stderr | grep -qi '^strict-transport-security'"
check "web landing 200" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' https://$WEB/)\" = 200 ]"
check "public page /@silteme 200" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' https://$WEB/@silteme)\" = 200 ]"
check "API /healthz 200" bash -c "[ \"\$(curl -s -o /dev/null -w '%{http_code}' https://$API/healthz)\" = 200 ]"
check "API /readyz 200 (DB+Redis)" bash -c "curl -s https://$API/readyz; [ \"\$(curl -s -o /dev/null -w '%{http_code}' https://$API/readyz)\" = 200 ]"
check "API public page JSON" bash -c "curl -s https://$API/v1/public/pages/silteme | head -c 300; [ \"\$(curl -s -o /dev/null -w '%{http_code}' https://$API/v1/public/pages/silteme)\" = 200 ]"
check "trace header returned (OTel)" bash -c "curl -sI https://$API/v1/public/pages/silteme | tee /dev/stderr | grep -qi '^traceparent'"
check "CDN in front (cf-ray)" bash -c "curl -sI https://$WEB/ | grep -qi '^cf-ray'"

echo "failed: $FAIL. Evidence: $OUT/checks.md"
echo "Manual: SSL Labs (https://www.ssllabs.com/ssltest/analyze.html?d=$WEB) → screenshot docs/infra/tls-proof.png"
exit "$FAIL"

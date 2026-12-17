#!/usr/bin/env bash
# EKS game day (#34): three faults against the real prod stack on AWS, under steady traffic from an in-cluster probe.
#   K1  all API pods killed at once (kubectl delete pod) - Deployment/ReplicaSet self-healing.
#   K2  a worker node drained (kubectl drain) - PDBs must keep >=1 api and web pod serving.
#   K3  RDS PostgreSQL rebooted (aws rds reboot-db-instance) - managed DB outage behind PgBouncer.
# After each experiment every checkout Idempotency-Key is replayed to prove no duplicate orders.
# Needs: kubectl + aws on the silteme account, pods loadtest/chaos-probe (node, hostAliases -> ingress) and loadtest/psql.
set -uo pipefail
export AWS_PROFILE=silteme AWS_REGION=eu-central-1
NS=silteme-prod; P="kubectl -n loadtest exec chaos-probe --"; OUT="${OUT:?}"; mkdir -p "$OUT"
API=https://api.silteme.org.kz
ts() { date -u +%H:%M:%S; }
log() { echo "[$(ts)] $*" | tee -a "$OUT/game-day.log"; }
sql() { kubectl -n loadtest exec psql -- sh -c "psql \"\$DB\" -Atc \"$1\""; }
probe() { # $1 name $2 seconds
  $P node /tmp/chaos-probe.mjs --api $API --seconds "$2" --rps 20 --out /tmp/$1-timeline.json > "$OUT/$1-probe.txt" 2>/dev/null &
  PROBE=$!
}
finish() { # $1 name
  wait $PROBE || true
  kubectl -n loadtest exec chaos-probe -- cat /tmp/$1-timeline.json > "$OUT/$1-timeline.json"
  log "$1 probe: $(cat "$OUT/$1-probe.txt")"
  log "$1 orders before replay: $(sql "select count(*) from orders where utm_source='chaos'")"
  log "$1 replay: $($P node -e '
    const t = JSON.parse(require("fs").readFileSync(process.argv[1]));
    (async () => { let ok = 0, other = 0;
      for (const { idempotency_key: key } of t.keys) {
        const r = await fetch(process.argv[2] + "/v1/public/checkout", { method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": key },
          body: JSON.stringify({ product_id: t.product_id, quantity: 1, payment_method: "kaspi",
            buyer: { name: "Chaos Probe", phone: "+77000000000" }, utm_source: "chaos" }) });
        (r.status === 200 || r.status === 201) ? ok++ : other++; }
      console.log(JSON.stringify({ replayed: t.keys.length, accepted: ok, rejected: other })); })();' /tmp/$1-timeline.json $API 2>/dev/null)"
  log "$1 orders after replay: $(sql "select count(*) || ' rows, ' || count(distinct idempotency_key) || ' distinct keys' from orders where utm_source='chaos'")"
}
pods() { kubectl -n $NS get pods -l "app.kubernetes.io/name in (api,web)" -o wide --no-headers | awk '{print $1,$2,$3,$7}' | tr '\n' ';'; }

: >> "$OUT/game-day.log"
sql "delete from orders where utm_source='chaos'" >/dev/null

if [ -z "${SKIP_K1:-}" ]; then
# K1
log "K1 start: probe 90s @20 rps; pods: $(pods)"; probe k1 90; sleep 20
log "K1 inject: kubectl delete pod -l app.kubernetes.io/name=api (all replicas)"
kubectl -n $NS delete pod -l app.kubernetes.io/name=api --wait=false >/dev/null
kubectl -n $NS rollout status deploy/silteme-api --timeout=120s >/dev/null && log "K1 api Ready again; pods: $(pods)"
finish k1
fi

# K2
sql "delete from orders where utm_source='chaos'" >/dev/null
LT=$(kubectl -n loadtest get pods -o jsonpath='{.items[*].spec.nodeName}')
NODE=$(kubectl -n $NS get pod -l app.kubernetes.io/name=api -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | sort | uniq -c | sort -rn | awk '{print $2}' | grep -vxF -f <(echo "$LT" | tr ' ' '\n') | head -1)
log "K2 start: probe 150s @20 rps; target node $NODE"; probe k2 150; sleep 20
log "K2 inject: kubectl drain $NODE"
kubectl drain "$NODE" --ignore-daemonsets --delete-emptydir-data --timeout=110s >> "$OUT/k2-drain.txt" 2>&1 && log "K2 drain complete; pods: $(pods)" || log "K2 drain did not finish in 110s (PDB held); pods: $(pods)"
finish k2
kubectl uncordon "$NODE" >/dev/null; log "K2 node uncordoned"

# K3
sql "delete from orders where utm_source='chaos'" >/dev/null
log "K3 start: probe 240s @20 rps"; probe k3 240; sleep 20
log "K3 inject: aws rds reboot-db-instance silteme"
aws rds reboot-db-instance --db-instance-identifier silteme --query 'DBInstance.DBInstanceStatus' --output text | xargs -I{} log "K3 rds status {}"
aws rds wait db-instance-available --db-instance-identifier silteme && log "K3 rds available again"
finish k3
log "done"

#!/usr/bin/env bash
# Backup & restore drill (#34) on a real Postgres 16 with WAL archiving:
#   1. Physical base backup (pg_basebackup) + logical dump (pg_dump -Fc)
#   2. New orders arrive AFTER the backup (they exist only in WAL)
#   3. Disaster: an operator runs `TRUNCATE orders CASCADE` by mistake
#   4. PITR: restore the base backup into a new data dir and replay the WAL archive up to just
#      before the DELETE (recovery_target_time). Measure RTO and RPO; verify row counts and checksums.
#   5. Restore the logical dump into a fresh database and compare.
#
#   PG_BIN=... PGDATA=... WAL_ARCHIVE=... WORK=... PGPORT=5433 OUT=docs/infra/evidence bash infra/drills/backup-restore-local.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
: "${PG_BIN:?}" "${PGDATA:?}" "${WAL_ARCHIVE:?}" "${WORK:?}"
PGPORT="${PGPORT:-5433}"
RPORT="${RPORT:-5434}"
OUT="${OUT:-$ROOT/docs/infra/evidence}"
mkdir -p "$OUT" "$WORK"
LOG="$OUT/backup-restore.log"
: >"$LOG"
log() { echo "[$(date -u +%H:%M:%S)] $*" | tee -a "$LOG"; }
q() { "$PG_BIN/psql" -h 127.0.0.1 -p "$1" -U postgres -d "${3:-silteme}" -Atc "$2"; }
win() { if command -v cygpath >/dev/null; then cygpath -w "$1"; else echo "$1"; fi; }
fingerprint() { # row count + order-independent checksum of the business tables
  q "$1" "select string_agg(t || '=' || n || ':' || h, ' ' order by t) from (
    select 'orders' t, count(*) n, coalesce(md5(string_agg(id::text || status || total_minor, ',' order by id)), '-') h from orders
    union all select 'products', count(*), coalesce(md5(string_agg(id::text || price_minor, ',' order by id)), '-') from products
    union all select 'pages', count(*), coalesce(md5(string_agg(id::text || version, ',' order by id)), '-') from pages) x" "${2:-silteme}"
}
insert_orders() { # $1 = how many, $2 = tag
  q "$PGPORT" "insert into orders (id, page_id, product_id, quantity, total_minor, currency, payment_method, status, reference,
      buyer_name, buyer_phone_enc, buyer_phone_last4, access_token_hash, idempotency_key, utm_source, expires_at)
    select gen_random_uuid(), p.page_id, p.id, 1, p.price_minor, 'KZT', 'kaspi', 'pending', '$2-' || g,
      'Drill Buyer', 'enc', '0000', md5(random()::text), '$2-' || g || '-' || md5(random()::text), 'drill', now() + interval '1 day'
    from generate_series(1, $1) g, lateral (select id, page_id, price_minor from products where type <> 'consultation' limit 1) p" >/dev/null
}

rm -rf "$WORK/base" "$WORK/restore" "$WORK/dump.pgc"

# 1. Backups ────────────────────────────────────────────────────────────────────────────────────
insert_orders 500 pre
log "before backup: $(fingerprint "$PGPORT")"
T=$(date +%s)
"$PG_BIN/pg_basebackup" -h 127.0.0.1 -p "$PGPORT" -U postgres -D "$(win "$WORK/base")" -X stream -c fast -l drill
log "pg_basebackup: $(( $(date +%s) - T ))s, $(du -sh "$WORK/base" | cut -f1)"
T=$(date +%s)
"$PG_BIN/pg_dump" -h 127.0.0.1 -p "$PGPORT" -U postgres -Fc -f "$(win "$WORK/dump.pgc")" silteme
log "pg_dump -Fc: $(( $(date +%s) - T ))s, $(du -h "$WORK/dump.pgc" | cut -f1)"
DUMP_FP=$(fingerprint "$PGPORT")

# 2. Writes after the backup (only in WAL) ─────────────────────────────────────────────────────
insert_orders 250 post
sleep 2
TARGET=$(q "$PGPORT" "select to_char(clock_timestamp(), 'YYYY-MM-DD HH24:MI:SS.US TZH')")
GOOD_FP=$(fingerprint "$PGPORT")
log "last good state at $TARGET: $GOOD_FP"
sleep 2

# 3. Disaster ──────────────────────────────────────────────────────────────────────────────────
q "$PGPORT" "truncate orders cascade" >/dev/null
DISASTER=$(date +%s)
log "DISASTER: truncate orders cascade → $(fingerprint "$PGPORT")"
q "$PGPORT" "select pg_switch_wal()" >/dev/null # close the WAL segment so it is archived
sleep 3

# 4. PITR into a new data dir ──────────────────────────────────────────────────────────────────
T=$(date +%s)
cp -r "$WORK/base" "$WORK/restore"
cat >>"$WORK/restore/postgresql.auto.conf" <<EOF
port = $RPORT
archive_mode = off
restore_command = 'copy "$(win "$WAL_ARCHIVE" | sed 's/\\/\\\\/g')\\\\%f" "%p"'
recovery_target_time = '$TARGET'
recovery_target_action = 'promote'
EOF
# Lesson from the first attempt: postgresql.conf treats \ as an escape, so Windows paths need \\.
touch "$WORK/restore/recovery.signal"
"$PG_BIN/pg_ctl" -D "$(win "$WORK/restore")" -l "$(win "$WORK/restore.log")" -w -t 120 start >/dev/null
for _ in $(seq 1 60); do [ "$(q "$RPORT" "select pg_is_in_recovery()")" = "f" ] && break; sleep 1; done
RTO=$(( $(date +%s) - T ))
PITR_FP=$(fingerprint "$RPORT")
log "PITR restored in ${RTO}s (restore step only), state: $PITR_FP"
[ "$PITR_FP" = "$GOOD_FP" ] && log "PITR VERIFIED: identical to last good state (RPO = 0 committed transactions before the target)" || log "PITR MISMATCH"
grep -E "recovery stopping|last completed transaction|redo done" "$WORK/restore.log" | sed 's/^/  pg: /' | tee -a "$LOG" || true
"$PG_BIN/pg_ctl" -D "$(win "$WORK/restore")" -w stop >/dev/null

# 5. Logical restore ───────────────────────────────────────────────────────────────────────────
q "$PGPORT" "drop database if exists silteme_restore" postgres >/dev/null
q "$PGPORT" "create database silteme_restore" postgres >/dev/null
T=$(date +%s)
"$PG_BIN/pg_restore" -h 127.0.0.1 -p "$PGPORT" -U postgres -d silteme_restore --no-owner "$(win "$WORK/dump.pgc")"
log "pg_restore: $(( $(date +%s) - T ))s, state: $(fingerprint "$PGPORT" silteme_restore)"
[ "$(fingerprint "$PGPORT" silteme_restore)" = "$DUMP_FP" ] && log "LOGICAL RESTORE VERIFIED: identical to dump time (RPO = writes after the dump: 250 orders lost)" || log "LOGICAL MISMATCH"

log "total incident-to-verified time: $(( $(date +%s) - DISASTER ))s"

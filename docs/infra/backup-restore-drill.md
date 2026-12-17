# Backup & restore drill (local, 2026-12-17)

| | |
| --- | --- |
| Environment | Local PostgreSQL 16.6, `wal_level=replica`, `archive_mode=on` (WAL archived to a separate directory). **Not RDS** (RDS uses automated snapshots + PITR, same principle) |
| Script | `infra/drills/backup-restore-local.sh` (re-runnable) |
| Evidence | [`evidence/backup-restore-2026-12-17/`](evidence/backup-restore-2026-12-17/) |

## Scenario
1. **Backups:** a physical base backup (`pg_basebackup -X stream`) and a logical dump (`pg_dump -Fc`).
2. **250 new orders arrive after the backups**, so they exist only in the WAL archive.
3. **Disaster:** an operator runs `TRUNCATE orders CASCADE` by mistake.
4. **PITR:** the base backup is restored into a new data dir, and the WAL archive is replayed to `recovery_target_time` = just before the TRUNCATE.
5. **Logical restore:** the dump is restored into a fresh database.

Every state is checked with a fingerprint: row count + an order-independent md5 of `orders`, `products` and `pages`.

## Results (run 2)
| Step | Time | Size | State | Verdict |
| --- | --- | --- | --- | --- |
| Before backup | — | — | orders = 500 | — |
| `pg_basebackup` | 5 s | 93 MB | | |
| `pg_dump -Fc` | < 1 s | 7.4 MB | | |
| Last good state | — | — | orders = 750 (`c1f050…`) | |
| After the disaster | — | — | orders = 0 | 💥 |
| **PITR restore** | **4 s** | | orders = 750 (`c1f050…`) | ✅ **identical; RPO = 0.** Postgres: "recovery stopping before commit of transaction 625230", i.e. exactly the TRUNCATE |
| Logical restore (`pg_restore`) | 5 s | | orders = 500 (`cff54a…`) | ✅ identical to dump time; **RPO = 250 orders lost** (everything after the dump) |
| Incident → verified data | **13 s** | | | |

**Conclusion:** a logical dump alone would have lost every order since the last dump. **PITR (base backup + WAL archive) is required.** On RDS this means automated backups with a retention ≥ 7 days (PITR is built in), plus a weekly snapshot copy to a second region.

## What went wrong (honestly)
- **Attempt 1 failed.** The restored server stopped with `FATAL: recovery ended before configured recovery target was reached`. `restore_command` could not find any WAL file: `postgresql.conf` treats `\` as an escape, and the Windows path had single backslashes. Fixed by doubling them. Log: `evidence/backup-restore-2026-12-17/attempt1-failed-restore.log`. This is exactly why drills exist: the backups were fine, but **the restore procedure was broken until it was tried**.
- Attempt 1's `TRUNCATE` also wiped the local load-test orders (60 141 rows). That data was synthetic, and the run 2 numbers start from a clean 500.

## Runbook: restore to a point in time
Standalone Postgres:
1. Pick the target time just **before** the bad statement (from app logs or the `pg_stat_statements` / audit log).
2. Restore the latest base backup to a new data dir, and add:
   ```
   restore_command = 'cp /wal-archive/%f "%p"'   # Windows: double the backslashes
   recovery_target_time = '<target>'
   recovery_target_action = 'promote'
   ```
3. Create `recovery.signal`, start on a spare port, and check the fingerprint and the business numbers.
4. Switch the app to it (or copy the lost rows back with `pg_dump -t orders --data-only`).

RDS: `aws rds restore-db-instance-to-point-in-time --source-db-instance-identifier silteme-prod --target-db-instance-identifier silteme-pitr --restore-time <target>`. Then verify, and repoint the RDS Proxy target or copy the rows back.

**Targets:** RPO ≤ 5 min (WAL/RDS PITR), RTO ≤ 30 min (restore + verify + switch). Drill: monthly.

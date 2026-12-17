// One Drizzle facade over two drivers:
//  * `postgres://…`  → postgres-js (prod/dev, through PgBouncer in transaction mode → prepare:false)
//  * `pglite://dir` or `pglite://memory` → in-process Postgres (WASM) for tests and zero-Docker local dev.
import { mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.js';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface Database {
  db: Db;
  /** Run a multi-statement SQL script (migrations). */
  execScript(sqlText: string): Promise<void>;
  /** Single parameterless query returning rows. */
  query<T = Record<string, unknown>>(sqlText: string): Promise<T[]>;
  /** Number of SQL statements issued by the app (used by AC-1.2 "cache hit never touches Postgres"). */
  queryCount(): number;
  close(): Promise<void>;
}

export async function createDatabase(url: string): Promise<Database> {
  let count = 0;
  const logger = { logQuery: () => void count++ };
  if (url.startsWith('pglite://')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const target = url.slice('pglite://'.length);
    if (target && target !== 'memory') await mkdir(target, { recursive: true });
    const client = target === 'memory' || target === '' ? new PGlite() : new PGlite(target);
    const db = drizzle(client, { schema, logger }) as unknown as Db;
    return {
      db,
      execScript: async (s) => void (await client.exec(s)),
      query: async <T>(s: string) => (await client.query(s)).rows as T[],
      queryCount: () => count,
      close: () => client.close(),
    };
  }
  const { default: postgres } = await import('postgres');
  const { drizzle } = await import('drizzle-orm/postgres-js');
  const sql = postgres(url, {
    max: Number(process.env.DB_POOL_MAX ?? 10),
    prepare: false, // required behind PgBouncer transaction pooling
    idle_timeout: 20,
    connect_timeout: 5,
  });
  const db = drizzle(sql, { schema, logger }) as unknown as Db;
  return {
    db,
    execScript: async (s) => void (await sql.unsafe(s).simple()),
    query: async <T>(s: string) => (await sql.unsafe(s)) as unknown as T[],
    queryCount: () => count,
    close: () => sql.end({ timeout: 5 }),
  };
}

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../drizzle');

/** Forward-only migrator: applies drizzle/*.sql in lexical order, records each in schema_migrations. */
export async function migrate(database: Database, dir = MIGRATIONS_DIR): Promise<string[]> {
  await database.execScript(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const done = new Set(
    (await database.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name),
  );
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const body = await readFile(path.join(dir, file), 'utf8');
    const safeName = file.replace(/'/g, "''");
    await database.execScript(
      `BEGIN;\n${body}\nINSERT INTO schema_migrations (name) VALUES ('${safeName}');\nCOMMIT;`,
    );
    applied.push(file);
  }
  return applied;
}

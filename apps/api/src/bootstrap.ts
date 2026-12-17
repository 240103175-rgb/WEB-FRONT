import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { loadConfig, type Config } from './config.js';
import type { AppContext } from './context.js';
import { createDatabase, migrate } from './db/client.js';
import { createIntegrations } from './integrations/index.js';
import { MemoryCache, RedisCache, type Cache } from './lib/cache.js';
import { Pii } from './lib/crypto.js';
import { BullJobQueue, InlineQueue, QUEUE_NAME, type JobQueue } from './lib/queue.js';

export interface Runtime {
  ctx: AppContext;
  redis?: Redis;
  close(): Promise<void>;
}

export async function createRuntime(
  cfg: Config = loadConfig(),
  opts: { migrate?: boolean } = {},
): Promise<Runtime> {
  const database = await createDatabase(cfg.DATABASE_URL);
  if (opts.migrate) await migrate(database);
  let cache: Cache = new MemoryCache();
  let queue: JobQueue = new InlineQueue();
  let redis: Redis | undefined;
  let bull: Queue | undefined;
  if (cfg.REDIS_URL) {
    redis = new Redis(cfg.REDIS_URL, { maxRetriesPerRequest: null, enableAutoPipelining: true });
    cache = new RedisCache(redis);
    bull = new Queue(QUEUE_NAME, { connection: redis });
    queue = new BullJobQueue(bull);
  }
  const ctx: AppContext = {
    cfg,
    database,
    db: database.db,
    cache,
    queue,
    integrations: createIntegrations(cfg),
    pii: new Pii(cfg.PII_ENC_KEY),
    async revalidateWeb(handle) {
      if (!cfg.WEB_REVALIDATE_URL) return;
      const res = await fetch(cfg.WEB_REVALIDATE_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(2000),
        headers: { 'Content-Type': 'application/json', 'x-revalidate-secret': cfg.WEB_REVALIDATE_SECRET },
        body: JSON.stringify({ tag: `page:${handle}` }),
      });
      // A 401 (secret mismatch) or 5xx must count as a failure, not silently succeed.
      if (!res.ok) throw new Error(`web revalidate returned ${res.status}`);
    },
  };
  return {
    ctx,
    redis,
    async close() {
      await bull?.close();
      redis?.disconnect();
      await database.close();
    },
  };
}

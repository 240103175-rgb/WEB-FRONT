import type { Config } from './config.js';
import type { Database, Db } from './db/client.js';
import type { Integrations } from './integrations/index.js';
import type { Cache } from './lib/cache.js';
import type { Pii } from './lib/crypto.js';
import type { JobQueue } from './lib/queue.js';

export interface AppContext {
  cfg: Config;
  database: Database;
  db: Db;
  cache: Cache;
  queue: JobQueue;
  integrations: Integrations;
  pii: Pii;
  /** Tell Next.js to revalidate the ISR tag for a page (best-effort, async). */
  revalidateWeb(handle: string): Promise<void>;
}

// Forward-only migrations; run as a Helm pre-upgrade Job before new pods roll out.
import { loadConfig } from '../config.js';
import { createDatabase, migrate } from '../db/client.js';

const db = await createDatabase(loadConfig().DATABASE_URL);
const applied = await migrate(db);
console.warn(JSON.stringify({ msg: 'migrations applied', applied }));
await db.close();

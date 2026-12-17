import { buildApp } from './app.js';
import { createRuntime } from './bootstrap.js';

const rt = await createRuntime(undefined, { migrate: process.env.MIGRATE_ON_BOOT === 'true' });
const app = await buildApp(rt.ctx, { logger: true });

// Graceful shutdown: readiness fails first, in-flight requests finish, then pools close (zero-downtime rollouts).
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, async () => {
    app.log.info({ sig }, 'shutting down');
    await app.close();
    await rt.close();
    process.exit(0);
  });
}

await app.listen({ host: '0.0.0.0', port: rt.ctx.cfg.PORT });

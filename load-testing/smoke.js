// Fast 20s smoke check verifying all 4 personas, HMAC signatures, and endpoints before full tier runs (#32).
import { loadSuiteConfig } from './lib/config.js';
import { runAsyncHeavy } from './personas/async-heavy.js';
import { runCreator } from './personas/creator.js';
import { runPowerUser } from './personas/power.js';
import { runVisitor } from './personas/visitor.js';

const cfg = loadSuiteConfig({ ...__ENV, TIER: '1K', RAMP: '5s', HOLD: '15s', COOLDOWN: '5s' });

export const options = {
  ...(__ENV.HOSTS_JSON ? { hosts: JSON.parse(__ENV.HOSTS_JSON) } : {}),
  vus: 2,
  iterations: 6,
  thresholds: {
    silteme_server_errors_5xx: ['rate==0'],
  },
};

export default function () {
  runVisitor(cfg);
  runCreator(cfg);
  runPowerUser(cfg);
  runAsyncHeavy(cfg);
}

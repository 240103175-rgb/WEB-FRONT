// Little's Law tier table, env-var configuration, and safety guards for Silteme load suite (#32).
// Pure ESM — importable from both k6 scripts and Node self-tests.

export const SESSION_DURATION_SEC = 120;
export const PEAK_HOUR_SHARE = 0.15;
// Avg protocol iterations per user session (page GET + beacons + 15% checkout / creator edits).
export const ORIGIN_ITERATIONS_PER_USER_SESSION = 4;

/**
 * Derive concurrency and arrival rate from Daily Active Users (DAU) via Little's Law:
 *   U_peak = DAU * 0.15 (users arriving in peak hour)
 *   lambda_users = U_peak / 3600 (users/sec)
 *   L = lambda_users * W (concurrent active users for W = 120s session)
 *   targetRps = ceil(lambda_users * ORIGIN_ITERATIONS_PER_USER_SESSION)
 *   fullOriginStressRps = round(L * 3.5) (pre-CDN worst-case origin RPS)
 */
export function deriveTier(name, dailyActiveUsers, browserVUs) {
  const peakHourUsers = dailyActiveUsers * PEAK_HOUR_SHARE;
  const userArrivalPerSec = peakHourUsers / 3600;
  const concurrentUsers = userArrivalPerSec * SESSION_DURATION_SEC;
  const originRps = Math.max(2, Math.ceil(userArrivalPerSec * ORIGIN_ITERATIONS_PER_USER_SESSION));
  const fullOriginRps = Math.max(5, Math.round(concurrentUsers * 3.5));
  const preAllocatedVUs = Math.max(5, Math.ceil(concurrentUsers));
  const maxVUs = Math.max(20, Math.ceil(concurrentUsers * 2.5));
  return {
    name,
    dailyActiveUsers,
    peakHourUsers,
    userArrivalPerSec: Number(userArrivalPerSec.toFixed(3)),
    concurrentUsers: Number(concurrentUsers.toFixed(1)),
    originRps,
    fullOriginRps,
    preAllocatedVUs,
    maxVUs,
    browserVUs,
  };
}

export const TIERS = {
  '1K': deriveTier('1K', 1_000, 2),
  '5K': deriveTier('5K', 5_000, 5),
  '10K': deriveTier('10K', 10_000, 10),
  '25K': deriveTier('25K', 25_000, 15),
  '50K': deriveTier('50K', 50_000, 25),
  '75K': deriveTier('75K', 75_000, 35),
  '100K': deriveTier('100K', 100_000, 50),
};

export const DEFAULT_WEIGHTS = {
  visitor: 60,
  creator: 25,
  power: 10,
  async: 5,
};

/** Parse PERSONA_WEIGHTS="visitor:60,creator:25,power:10,async:5" and normalize to fractions summing to 1. */
export function parsePersonaWeights(raw) {
  const weights = { ...DEFAULT_WEIGHTS };
  if (raw && String(raw).trim()) {
    for (const part of String(raw).split(',')) {
      const [k, v] = part.split(':').map((s) => s.trim());
      const num = Number(v);
      if (k in weights && Number.isFinite(num) && num >= 0) {
        weights[k] = num;
      }
    }
  }
  const sum = Object.values(weights).reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new Error('PERSONA_WEIGHTS must have a positive sum');
  return {
    raw: weights,
    fractions: {
      visitor: weights.visitor / sum,
      creator: weights.creator / sum,
      power: weights.power / sum,
      async: weights.async / sum,
    },
  };
}

const FORBIDDEN_TARGET_RE = /\/(health|healthz|readyz)(\/|$|\?)/i;

export function assertSafeConfig(cfg) {
  if (FORBIDDEN_TARGET_RE.test(cfg.apiUrl) || FORBIDDEN_TARGET_RE.test(cfg.baseUrl)) {
    throw new Error('Health probes (/health, /healthz, /readyz) are NEVER valid load-test targets');
  }
  if (cfg.externalApisMode !== 'mock' && !cfg.allowLiveExternal) {
    throw new Error(
      'Refusing to run load test with EXTERNAL_APIS_MODE!=mock. Set EXTERNAL_APIS_MODE=mock (or ALLOW_LIVE_EXTERNAL=true to override).',
    );
  }
}

export function loadSuiteConfig(env) {
  const tierName = String(env.TIER ?? '1K').toUpperCase();
  const tier = TIERS[tierName];
  if (!tier) {
    throw new Error(`Unknown TIER "${tierName}". Valid tiers: ${Object.keys(TIERS).join(', ')}`);
  }

  const mode = String(env.LOAD_PROFILE ?? 'origin').toLowerCase(); // origin (post-CDN) | full (pre-CDN stress)
  const baseRate = mode === 'full' ? tier.fullOriginRps : tier.originRps;
  const arrivalRate = env.ARRIVAL_RATE ? Number(env.ARRIVAL_RATE) : baseRate;
  if (!Number.isFinite(arrivalRate) || arrivalRate <= 0) {
    throw new Error(`Invalid ARRIVAL_RATE: ${env.ARRIVAL_RATE}`);
  }

  const cfg = {
    tier,
    loadProfile: mode,
    arrivalRate,
    ramp: env.RAMP ?? '30s',
    hold: env.HOLD ?? '2m',
    cooldown: env.COOLDOWN ?? '15s',
    weights: parsePersonaWeights(env.PERSONA_WEIGHTS),
    baseUrl: String(env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
    apiUrl: String(env.API_URL ?? 'http://localhost:4000').replace(/\/$/, ''),
    externalApisMode: String(env.EXTERNAL_APIS_MODE ?? 'mock').toLowerCase(),
    allowLiveExternal: String(env.ALLOW_LIVE_EXTERNAL ?? 'false').toLowerCase() === 'true',
    enableBrowser: String(env.ENABLE_BROWSER ?? 'false').toLowerCase() === 'true',
    browserVUs: env.BROWSER_VUS ? Number(env.BROWSER_VUS) : tier.browserVUs,
    seedPages: Math.max(1, Number(env.SEED_PAGES ?? 20)),
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET ?? 'whsec_mock_secret',
    telegramWebhookSecret: env.TELEGRAM_WEBHOOK_SECRET ?? 'dev-telegram-secret',
    telegramBotToken: env.TELEGRAM_BOT_TOKEN ?? '000000:mock',
    p95SloMs: Number(env.P95_SLO_MS ?? 300),
    publicPageP95SloMs: Number(env.PUBLIC_PAGE_P95_SLO_MS ?? 150),
  };

  assertSafeConfig(cfg);
  return cfg;
}

export function buildScenarios(cfg) {
  const scenarios = {};
  const personas = [
    ['visitor', 'visitorFlow'],
    ['creator', 'creatorFlow'],
    ['power', 'powerFlow'],
    ['async', 'asyncHeavyFlow'],
  ];

  for (const [name, exec] of personas) {
    const frac = cfg.weights.fractions[name];
    if (frac <= 0) continue;
    const targetRate = Math.max(1, Math.round(cfg.arrivalRate * frac));
    const preVUs = Math.max(2, Math.ceil(cfg.tier.preAllocatedVUs * frac));
    const maxVUs = Math.max(preVUs * 2, Math.ceil(cfg.tier.maxVUs * frac));
    scenarios[name] = {
      executor: 'ramping-arrival-rate',
      exec,
      startRate: Math.max(1, Math.floor(targetRate * 0.2)),
      timeUnit: '1s',
      preAllocatedVUs: preVUs,
      maxVUs,
      stages: [
        { target: targetRate, duration: cfg.ramp },
        { target: targetRate, duration: cfg.hold },
        { target: 0, duration: cfg.cooldown },
      ],
      tags: { persona: name, tier: cfg.tier.name },
    };
  }

  if (cfg.enableBrowser && cfg.browserVUs > 0) {
    scenarios.browser_vitals = {
      executor: 'constant-vus',
      exec: 'browserFlow',
      vus: cfg.browserVUs,
      duration: cfg.hold,
      options: { browser: { type: 'chromium' } },
      tags: { persona: 'browser', tier: cfg.tier.name },
    };
  }

  return scenarios;
}

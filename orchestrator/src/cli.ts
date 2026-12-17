#!/usr/bin/env tsx
// orch run "<request>" [--dry-run] | resume <id> | approve <id> | status [id] | report [--out file] [--label text]
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ClaudeCodeRunner,
  ConsoleNotifier,
  GhCli,
  GitWorktrees,
  PnpmChecks,
  TelegramNotifier,
} from './adapters.ts';
import { advance, approve, DEFAULT_BUDGET, newRun } from './engine.ts';
import { fakePorts } from './fakes.ts';
import { finopsMarkdown } from './finops.ts';
import { FileStore } from './store.ts';
import type { Budget, Ports, RequestSource } from './types.ts';

// Package dir, independent of the current working directory (pnpm --filter runs inside orchestrator/).
const PKG = resolve(fileURLToPath(new URL('..', import.meta.url)));
const REPO = resolve(process.env.ORCH_REPO ?? resolve(PKG, '..'));

export function budgetFromEnv(env = process.env): Budget {
  const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    maxDevQaLoops: num(env.ORCH_MAX_LOOPS, DEFAULT_BUDGET.maxDevQaLoops),
    maxTokens: num(env.ORCH_MAX_TOKENS, DEFAULT_BUDGET.maxTokens),
    maxUsd: num(env.ORCH_MAX_USD, DEFAULT_BUDGET.maxUsd),
  };
}

export function realPorts(env = process.env): Ports {
  const token = env.TELEGRAM_DEV_BOT_TOKEN;
  return {
    agent: new ClaudeCodeRunner(),
    git: new GitWorktrees(REPO),
    github: new GhCli(REPO),
    checks: new PnpmChecks(),
    notify: token ? new TelegramNotifier(token) : new ConsoleNotifier(),
    config: {
      baseBranch: env.ORCH_BASE_BRANCH ?? 'main',
      devUrl: () => env.ORCH_DEV_URL ?? 'https://dev.silteme.org.kz',
      devWorkflow: 'deploy-dev.yml',
      prodWorkflow: 'deploy-prod.yml',
    },
  };
}

export function storeFor(dryRun: boolean, env = process.env) {
  return new FileStore(resolve(env.ORCH_RUN_DIR ?? resolve(PKG, dryRun ? '.runs-dry' : '.runs')));
}

/** Start a run from any entry point (CLI or the phone bot). */
export async function startRun(request: RequestSource, opts: { dryRun?: boolean; ports?: Ports } = {}) {
  const ports = opts.ports ?? (opts.dryRun ? fakePorts() : realPorts());
  const store = storeFor(!!opts.dryRun);
  const state = newRun(request, budgetFromEnv());
  await store.save(state);
  return advance(state, ports, store);
}

interface Cli {
  args: string[];
  dryRun: boolean;
  flag(name: string): string | undefined;
  store: ReturnType<typeof storeFor>;
  ports: Ports;
}

const COMMANDS: Record<string, (c: Cli, cmd: string) => Promise<void>> = {
  async run({ args, dryRun, ports }) {
    if (!args[0]) throw new Error('usage: orch run "<request>" [--dry-run]');
    const s = await startRun({ text: args[0], source: 'cli' }, { dryRun, ports });
    print({ id: s.id, status: s.status, node: s.node, pr: s.pr?.url, usage: s.usage });
  },
  async resume(c, cmd) {
    const s = await c.store.load(c.args[0] ?? '');
    if (!s) throw new Error(`unknown run ${c.args[0]}`);
    if (cmd === 'resume' && s.status === 'failed') s.status = 'running'; // retry the failed node
    const out = cmd === 'approve' ? await approve(s, c.ports, c.store) : await advance(s, c.ports, c.store);
    print({ id: out.id, status: out.status, node: out.node });
  },
  async status({ args, store }) {
    if (args[0]) return print({ state: await store.load(args[0]), events: await store.events(args[0]) });
    const all = await store.list();
    print(all.map((s) => ({ id: s.id, status: s.status, node: s.node, usd: s.usage.usd })));
  },
  async report({ store, flag, dryRun }) {
    const runs = await store.list();
    const events = (await Promise.all(runs.map((r) => store.events(r.id)))).flat();
    const label = flag('label') ?? (dryRun ? 'dry-run: scripted agents, no tokens spent' : 'live runs');
    const md = finopsMarkdown(runs, events, label);
    const out = flag('out');
    if (out) await writeFile(out, md);
    else process.stdout.write(md);
  },
};
COMMANDS.approve = COMMANDS.resume!;

async function main(argv: string[]) {
  const [cmd = '', ...rest] = argv;
  const dryRun = rest.includes('--dry-run');
  const handler = COMMANDS[cmd];
  if (!handler) throw new Error(`commands: ${Object.keys(COMMANDS).join(' | ')}`);
  await handler(
    {
      args: rest.filter((a, i) => !a.startsWith('--') && !rest[i - 1]?.match(/^--(out|label)$/)),
      dryRun,
      flag: (name) => {
        const i = rest.indexOf(`--${name}`);
        return i >= 0 ? rest[i + 1] : undefined;
      },
      store: storeFor(dryRun),
      ports: dryRun ? fakePorts() : realPorts(),
    },
    cmd,
  );
}

function print(v: unknown) {
  process.stdout.write(`${JSON.stringify(v, null, 2)}\n`);
}

if (process.argv[1] && /cli\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2)).catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}

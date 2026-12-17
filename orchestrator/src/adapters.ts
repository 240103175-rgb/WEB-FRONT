// Real side-effect adapters. Every external command has a timeout; nothing here can touch `main`.
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type {
  AgentCall,
  AgentResult,
  AgentRunner,
  ChecksPort,
  GitHubPort,
  GitPort,
  Notifier,
  QaResult,
  RunState,
} from './types.ts';

export interface ShResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function sh(
  cmd: string,
  args: string[],
  opts: { cwd?: string; timeoutMs?: number; input?: string } = {},
) {
  return new Promise<ShResult>((res) => {
    const child = execFile(
      cmd,
      args,
      // No shell: arguments are never re-parsed, so titles and bodies cannot inject commands.
      // Runs on Linux/macOS/WSL (the CI runner or a devbox); Windows .cmd shims are not supported.
      { cwd: opts.cwd, timeout: opts.timeoutMs ?? 120_000, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
        res({ code, stdout: String(stdout), stderr: String(stderr) });
      },
    );
    if (opts.input) child.stdin?.end(opts.input);
  });
}

async function must(cmd: string, args: string[], opts: { cwd?: string; timeoutMs?: number } = {}) {
  const r = await sh(cmd, args, opts);
  if (r.code !== 0) throw new Error(`${cmd} ${args[0]} failed (${r.code}): ${r.stderr.slice(-500)}`);
  return r.stdout.trim();
}

const PROTECTED = /^(main|master|prod|production)$/;

// ── Agent: Claude Code headless (`claude -p`) ───────────────────────────────────────────────
interface ClaudeJson {
  result?: string;
  total_cost_usd?: number;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  is_error?: boolean;
}

export class ClaudeCodeRunner implements AgentRunner {
  constructor(
    private readonly bin = process.env.ORCH_AGENT_BIN ?? 'claude',
    private readonly timeoutMs = 30 * 60_000,
  ) {}

  async run(call: AgentCall): Promise<AgentResult> {
    const args = [
      '-p',
      '--output-format',
      'json',
      '--max-turns',
      String(call.maxTurns),
      '--permission-mode',
      call.readOnly ? 'plan' : 'acceptEdits',
      ...(call.readOnly
        ? []
        : ['--allowedTools', 'Read,Edit,Write,Glob,Grep,Bash(pnpm:*),Bash(git status:*),Bash(git diff:*)']),
    ];
    // The prompt goes over stdin: never through a shell-interpolated argument.
    const r = await sh(this.bin, args, { cwd: call.cwd, timeoutMs: this.timeoutMs, input: call.prompt });
    const parsed = parseClaudeJson(r.stdout);
    if (!parsed || r.code !== 0 || parsed.is_error) {
      throw new Error(`agent ${call.role} failed (${r.code}): ${(parsed?.result ?? r.stderr).slice(-400)}`);
    }
    return { text: parsed.result ?? '', tokens: tokensOf(parsed), usd: parsed.total_cost_usd ?? 0 };
  }
}

export function parseClaudeJson(stdout: string): ClaudeJson | null {
  const line = stdout
    .trim()
    .split('\n')
    .reverse()
    .find((l) => l.startsWith('{'));
  if (!line) return null;
  try {
    return JSON.parse(line) as ClaudeJson;
  } catch {
    return null;
  }
}

export function tokensOf(j: ClaudeJson): number {
  const u = j.usage ?? {};
  return (
    (u.input_tokens ?? 0) +
    (u.output_tokens ?? 0) +
    (u.cache_creation_input_tokens ?? 0) +
    (u.cache_read_input_tokens ?? 0)
  );
}

// ── Git worktrees ───────────────────────────────────────────────────────────────────────────
export class GitWorktrees implements GitPort {
  constructor(
    private readonly repo: string,
    private readonly root = resolve(repo, '..', '.orch-worktrees'),
  ) {}

  async createWorktree(branch: string, base: string): Promise<string> {
    if (PROTECTED.test(branch)) throw new Error(`refusing to work on protected branch ${branch}`);
    const path = join(this.root, branch.replace(/[^\w.-]+/g, '_'));
    await mkdir(dirname(path), { recursive: true });
    await must('git', ['fetch', 'origin', base], { cwd: this.repo });
    await must('git', ['worktree', 'add', '-B', branch, path, `origin/${base}`], { cwd: this.repo });
    return path;
  }

  async commitAll(cwd: string, message: string): Promise<boolean> {
    await must('git', ['add', '-A'], { cwd });
    const staged = await sh('git', ['diff', '--cached', '--quiet'], { cwd });
    if (staged.code === 0) return false;
    // Secret guard before anything leaves the machine.
    const names = await must('git', ['diff', '--cached', '--name-only'], { cwd });
    if (names.split('\n').some((n) => /(^|\/)\.env$|\.pem$|id_rsa/.test(n)))
      throw new Error('refusing to commit a secret file');
    await must(
      'git',
      ['commit', '-m', `${message}\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`],
      { cwd },
    );
    return true;
  }

  async push(cwd: string, branch: string): Promise<void> {
    if (PROTECTED.test(branch)) throw new Error(`refusing to push ${branch}`);
    await must('git', ['push', '-u', 'origin', `HEAD:refs/heads/${branch}`], { cwd, timeoutMs: 300_000 });
  }

  async diff(cwd: string, base: string): Promise<string> {
    return (await sh('git', ['diff', `origin/${base}...HEAD`], { cwd })).stdout;
  }
}

// ── GitHub via gh CLI ───────────────────────────────────────────────────────────────────────
export class GhCli implements GitHubPort {
  constructor(private readonly repo: string) {}

  async createIssue(input: { title: string; body: string; labels: string[] }) {
    const url = await must(
      'gh',
      [
        'issue',
        'create',
        '--title',
        input.title,
        '--body',
        input.body,
        ...input.labels.flatMap((l) => ['--label', l]),
      ],
      { cwd: this.repo },
    );
    return { number: Number(url.split('/').pop()), url };
  }
  async comment(issue: number, body: string) {
    await must('gh', ['issue', 'comment', String(issue), '--body', body], { cwd: this.repo });
  }
  async createPr(input: { branch: string; base: string; title: string; body: string; labels: string[] }) {
    const url = await must(
      'gh',
      [
        'pr',
        'create',
        '--head',
        input.branch,
        '--base',
        input.base,
        '--title',
        input.title,
        '--body',
        input.body,
        ...input.labels.flatMap((l) => ['--label', l]),
      ],
      { cwd: this.repo },
    );
    return { number: Number(url.split('/').pop()), url };
  }
  async isMerged(pr: number) {
    return (
      (await must('gh', ['pr', 'view', String(pr), '--json', 'mergedAt', '--jq', '.mergedAt'], {
        cwd: this.repo,
      })) !== ''
    );
  }
  async dispatch(workflow: string, ref: string, inputs: Record<string, string>) {
    const since = Date.now() - 5_000;
    await must(
      'gh',
      [
        'workflow',
        'run',
        workflow,
        '--ref',
        ref,
        ...Object.entries(inputs).flatMap(([k, v]) => ['-f', `${k}=${v}`]),
      ],
      { cwd: this.repo },
    );
    return this.waitForRun(workflow, ref, since);
  }

  /** #96: a dispatch only queues a run; wait for the run it created and return its conclusion. */
  private async waitForRun(workflow: string, ref: string, since: number, timeoutMs = 30 * 60_000) {
    const deadline = Date.now() + timeoutMs;
    let id: string | undefined;
    while (Date.now() < deadline) {
      if (!id) {
        const runs = JSON.parse(
          await must(
            'gh',
            [
              'run',
              'list',
              '--workflow',
              workflow,
              '--branch',
              ref,
              '--event',
              'workflow_dispatch',
              '--limit',
              '5',
              '--json',
              'databaseId,createdAt',
            ],
            { cwd: this.repo },
          ),
        ) as { databaseId: number; createdAt: string }[];
        id = runs.find((r) => Date.parse(r.createdAt) >= since)?.databaseId.toString();
      }
      if (id) {
        const run = JSON.parse(
          await must('gh', ['run', 'view', id, '--json', 'status,conclusion'], { cwd: this.repo }),
        ) as { status: string; conclusion: string };
        if (run.status === 'completed') return run.conclusion || 'unknown';
      }
      await new Promise((r) => setTimeout(r, 10_000));
    }
    return id ? 'timed_out' : 'not_found';
  }
}

// ── QA: the same gates as CI, run inside the worktree ───────────────────────────────────────
export const QA_STEPS: [name: string, cmd: string, args: string[]][] = [
  ['install', 'pnpm', ['install', '--frozen-lockfile']],
  ['lint', 'pnpm', ['lint']],
  ['typecheck', 'pnpm', ['typecheck']],
  ['unit', 'pnpm', ['test']],
  ['integration', 'pnpm', ['test:int']],
  ['contract', 'pnpm', ['test:contract']],
  ['drift', 'pnpm', ['check:drift']],
  ['e2e', 'pnpm', ['test:e2e']],
];

export class PnpmChecks implements ChecksPort {
  async run(cwd: string): Promise<QaResult> {
    const rows: string[] = [];
    const failures: string[] = [];
    for (const [name, cmd, args] of QA_STEPS) {
      const t0 = Date.now();
      const r = await sh(cmd, args, { cwd, timeoutMs: 20 * 60_000 });
      const s = ((Date.now() - t0) / 1000).toFixed(0);
      rows.push(`| ${name} | ${r.code === 0 ? '✅' : '❌'} | ${s}s |`);
      if (r.code !== 0) {
        failures.push(`${name}: ${(r.stdout + r.stderr).split('\n').slice(-30).join('\n')}`);
        if (name === 'install') break; // nothing else can run
      }
    }
    return {
      passed: failures.length === 0,
      failures,
      report: `| Check | Result | Time |\n| --- | --- | --- |\n${rows.join('\n')}`,
    };
  }
}

// ── Notifiers ───────────────────────────────────────────────────────────────────────────────
export class ConsoleNotifier implements Notifier {
  async send(state: RunState, text: string) {
    process.stdout.write(`[${state.id}] ${text}\n`);
  }
}

/** Replies to the chat that sent a phone request; falls back to stdout for CLI runs. */
export class TelegramNotifier implements Notifier {
  private readonly fallback = new ConsoleNotifier();
  constructor(private readonly token: string) {}

  async send(state: RunState, text: string) {
    if (state.request.source !== 'telegram' || !state.request.chatId) return this.fallback.send(state, text);
    await telegramCall(this.token, 'sendMessage', {
      chat_id: state.request.chatId,
      text,
      disable_web_page_preview: true,
    });
  }
}

export async function telegramCall(
  token: string,
  method: string,
  body: unknown,
  attempts = 3,
): Promise<unknown> {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(method === 'getUpdates' ? 35_000 : 5_000),
      });
      const json = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
      if (!json.ok) throw new Error(json.description ?? `telegram ${method} failed`);
      return json.result;
    } catch (e) {
      if (i >= attempts) throw e;
      await new Promise((r) => setTimeout(r, 2 ** i * 250 + Math.random() * 250)); // backoff + jitter
    }
  }
}

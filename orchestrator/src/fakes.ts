// Deterministic fakes: power `--dry-run` and the tests. A dry run proves the graph, budgets and
// traces without spending tokens or touching GitHub. Its traces are labelled `dry-run`.
import type {
  AgentCall,
  AgentResult,
  AgentRunner,
  ChecksPort,
  GitHubPort,
  GitPort,
  Notifier,
  Ports,
  QaResult,
  RunState,
} from './types.ts';

type Script = Partial<Record<AgentCall['role'], (call: AgentCall, n: number) => Partial<AgentResult>>>;

export class ScriptedAgent implements AgentRunner {
  readonly calls: AgentCall[] = [];
  constructor(private readonly script: Script = {}) {}
  async run(call: AgentCall): Promise<AgentResult> {
    this.calls.push(call);
    const n = this.calls.filter((c) => c.role === call.role).length;
    const r = this.script[call.role]?.(call, n) ?? {};
    return { text: r.text ?? DEFAULT_TEXT[call.role], tokens: r.tokens ?? 10_000, usd: r.usd ?? 0.05 };
  }
}

const DEFAULT_TEXT: Record<AgentCall['role'], string> = {
  intake: JSON.stringify({
    decision: 'approve',
    reason: 'Clear, in scope',
    title: 'Add order notes field',
    kind: 'feat',
    labels: ['feature', 'backend'],
  }),
  pm: 'PRD §F10 added; AC-10.1..10.3 added; openapi: Order.notes',
  eng_review: '1. Nullable column, forward-only migration. 2. Escape notes in Telegram message.',
  dev: 'Implemented with tests.',
  redteam: JSON.stringify({ blocking: [], advisory: [] }),
};

export class FakeGit implements GitPort {
  readonly commits: string[] = [];
  readonly pushed: string[] = [];
  async createWorktree(branch: string) {
    return `/tmp/wt/${branch}`;
  }
  async commitAll(_cwd: string, message: string) {
    this.commits.push(message);
    return true;
  }
  async push(_cwd: string, branch: string) {
    if (/^(main|master)$/.test(branch)) throw new Error('refusing to push main');
    this.pushed.push(branch);
  }
  async diff() {
    return 'diff --git a/x b/x\n+change';
  }
}

export class FakeGitHub implements GitHubPort {
  readonly issues: { title: string; body: string; labels: string[] }[] = [];
  readonly comments: { issue: number; body: string }[] = [];
  readonly prs: { branch: string; body: string; labels: string[] }[] = [];
  readonly dispatches: { workflow: string; ref: string }[] = [];
  merged = false;
  /** Conclusion every dispatched workflow run ends with. */
  conclusion = 'success';
  async createIssue(i: { title: string; body: string; labels: string[] }) {
    this.issues.push(i);
    return {
      number: 100 + this.issues.length,
      url: `https://github.com/example/repo/issues/${100 + this.issues.length}`,
    };
  }
  async comment(issue: number, body: string) {
    this.comments.push({ issue, body });
  }
  async createPr(p: { branch: string; base: string; title: string; body: string; labels: string[] }) {
    this.prs.push(p);
    return {
      number: 200 + this.prs.length,
      url: `https://github.com/example/repo/pull/${200 + this.prs.length}`,
    };
  }
  async isMerged() {
    return this.merged;
  }
  async dispatch(workflow: string, ref: string) {
    this.dispatches.push({ workflow, ref });
    return this.conclusion;
  }
}

export class FakeChecks implements ChecksPort {
  runs = 0;
  /** Results per call; the last one repeats. */
  constructor(private readonly results: boolean[] = [true]) {}
  async run(): Promise<QaResult> {
    const ok = this.results[Math.min(this.runs, this.results.length - 1)] ?? true;
    this.runs++;
    return {
      passed: ok,
      failures: ok ? [] : ['unit: expected 422, received 500'],
      report: `| Check | Result |\n| --- | --- |\n| unit | ${ok ? '✅' : '❌'} |`,
    };
  }
}

export class MemoryNotifier implements Notifier {
  readonly sent: string[] = [];
  async send(_s: RunState, text: string) {
    this.sent.push(text);
  }
}

export function fakePorts(over: Partial<Ports> = {}): Ports & {
  agent: ScriptedAgent;
  git: FakeGit;
  github: FakeGitHub;
  checks: FakeChecks;
  notify: MemoryNotifier;
} {
  return {
    agent: new ScriptedAgent(),
    git: new FakeGit(),
    github: new FakeGitHub(),
    checks: new FakeChecks(),
    notify: new MemoryNotifier(),
    config: {
      baseBranch: 'main',
      devUrl: () => 'https://dev.silteme.kz',
      devWorkflow: 'deploy-dev.yml',
      prodWorkflow: 'deploy-prod.yml',
    },
    ...over,
  } as never;
}

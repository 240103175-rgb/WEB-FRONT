// Orchestrator domain: one run = one feature request travelling through the agent graph.

export const NODES = [
  'intake',
  'pm',
  'eng_review',
  'dev',
  'qa',
  'deploy_dev',
  'await_approval',
  'deploy_prod',
  'reply',
  'escalate',
  'done',
] as const;
export type NodeName = (typeof NODES)[number];

export type RunStatus =
  'running' | 'awaiting_approval' | 'rejected' | 'clarify' | 'escalated' | 'done' | 'failed';

export interface Budget {
  /** Dev ↔ QA round trips before escalating to a human. */
  maxDevQaLoops: number;
  maxTokens: number;
  maxUsd: number;
}

export interface RequestSource {
  text: string;
  source: 'cli' | 'telegram';
  /** Telegram chat that sent the request (replies go back there). */
  chatId?: number;
  voice?: boolean;
}

export interface QaResult {
  passed: boolean;
  /** Markdown table of every check, for the PR body. */
  report: string;
  failures: string[];
}

export interface RunState {
  id: string;
  request: RequestSource;
  status: RunStatus;
  node: NodeName;
  budget: Budget;
  usage: { tokens: number; usd: number };
  devQaLoops: number;
  intake?: {
    decision: 'approve' | 'reject' | 'clarify';
    reason: string;
    title: string;
    labels: string[];
    kind: 'feat' | 'fix';
  };
  issue?: { number: number; url: string };
  branch?: string;
  worktree?: string;
  specSummary?: string;
  engNotes?: string;
  qa?: QaResult;
  pr?: { number: number; url: string };
  previewUrl?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RunEvent {
  at: string;
  runId: string;
  type: 'enter' | 'exit' | 'usage' | 'note' | 'error';
  node: NodeName;
  to?: NodeName;
  ms?: number;
  tokens?: number;
  usd?: number;
  detail?: string;
}

// ── Ports: everything with a side effect is injected, so the graph is testable and dry-runnable ──

export type AgentRole = 'intake' | 'pm' | 'eng_review' | 'dev' | 'redteam';
export interface AgentCall {
  role: AgentRole;
  prompt: string;
  cwd: string;
  /** Read-only agents may not edit files (plan mode). */
  readOnly: boolean;
  maxTurns: number;
}
export interface AgentResult {
  text: string;
  tokens: number;
  usd: number;
}
export interface AgentRunner {
  run(call: AgentCall): Promise<AgentResult>;
}

export interface GitPort {
  /** New branch in its own worktree, cut from origin/<base>. Never `main`. */
  createWorktree(branch: string, base: string): Promise<string>;
  /** Returns false when there was nothing to commit. */
  commitAll(cwd: string, message: string): Promise<boolean>;
  push(cwd: string, branch: string): Promise<void>;
  diff(cwd: string, base: string): Promise<string>;
}

export interface GitHubPort {
  createIssue(input: {
    title: string;
    body: string;
    labels: string[];
  }): Promise<{ number: number; url: string }>;
  comment(issue: number, body: string): Promise<void>;
  createPr(input: {
    branch: string;
    base: string;
    title: string;
    body: string;
    labels: string[];
  }): Promise<{ number: number; url: string }>;
  isMerged(pr: number): Promise<boolean>;
  /** Dispatches a workflow and resolves with the run's conclusion (`success`, `skipped`, `failure`…). */
  dispatch(workflow: string, ref: string, inputs: Record<string, string>): Promise<string>;
}

export interface ChecksPort {
  run(cwd: string): Promise<QaResult>;
}

export interface Notifier {
  send(state: RunState, text: string): Promise<void>;
}

export interface OrchestratorConfig {
  baseBranch: string;
  /** Preview URL for a deployed branch (dev.<domain>). */
  devUrl: (branch: string) => string;
  devWorkflow: string;
  prodWorkflow: string;
}

export interface Ports {
  agent: AgentRunner;
  git: GitPort;
  github: GitHubPort;
  checks: ChecksPort;
  notify: Notifier;
  config: OrchestratorConfig;
}

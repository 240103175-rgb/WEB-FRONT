// Graph nodes. Each returns the next node and a patch; the engine owns persistence and budgets.
import { z } from 'zod';
import { devPrompt, engReviewPrompt, intakePrompt, pmPrompt, redTeamPrompt } from './prompts.ts';
import type { AgentCall, AgentResult, NodeName, Ports, RunState } from './types.ts';

export interface NodeCtx {
  state: RunState;
  ports: Ports;
  agent(call: AgentCall): Promise<AgentResult>;
  note(detail: string): Promise<void>;
}
export type NodeResult = { to: NodeName; patch?: Partial<RunState> };
type Node = (ctx: NodeCtx) => Promise<NodeResult>;

const ALLOWED_LABELS = new Set([
  'feature',
  'bug',
  'frontend',
  'backend',
  'spec',
  'security',
  'integration',
  'e2e-test',
  'infra',
  'product',
]);

const IntakeReply = z.object({
  decision: z.enum(['approve', 'reject', 'clarify']),
  reason: z.string().min(1).max(500),
  title: z.string().min(3).max(120),
  kind: z.enum(['feat', 'fix']).default('feat'),
  labels: z.array(z.string()).default([]),
});

const RedTeamReply = z.object({
  blocking: z.array(z.string()).default([]),
  advisory: z.array(z.string()).default([]),
});

/** First JSON object in an LLM reply (models sometimes wrap it in prose or a code fence). */
export function parseJson<S extends z.ZodTypeAny>(text: string, schema: S): z.output<S> | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const r = schema.safeParse(JSON.parse(m[0]));
    return r.success ? (r.data as z.output<S>) : null;
  } catch {
    return null;
  }
}

export function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'change'
  );
}

const intake: Node = async ({ state: s, agent }) => {
  const r = await agent({ role: 'intake', prompt: intakePrompt(s), cwd: '.', readOnly: true, maxTurns: 1 });
  const reply = parseJson(r.text, IntakeReply);
  if (!reply) {
    const patch = {
      intake: {
        decision: 'clarify' as const,
        reason: 'Could not understand the request — please rephrase it in one sentence.',
        title: '',
        labels: [],
        kind: 'feat' as const,
      },
    };
    return { to: 'reply', patch };
  }
  const labels = new Set(reply.labels.filter((l) => ALLOWED_LABELS.has(l)));
  labels.add('ai-agent');
  labels.add(reply.kind === 'fix' ? 'bug' : 'feature');
  if (s.request.source === 'telegram') labels.add('phone-triggered');
  return {
    to: reply.decision === 'approve' ? 'pm' : 'reply',
    patch: { intake: { ...reply, labels: [...labels].sort() } },
  };
};

const reply: Node = async ({ state: s, ports }) => {
  const d = s.intake?.decision ?? 'clarify';
  await ports.notify.send(
    s,
    `${d === 'reject' ? '🙅 Not now' : '❓ Need detail'}: ${s.intake?.reason ?? ''}`,
  );
  return { to: 'done', patch: { status: d === 'reject' ? 'rejected' : 'clarify' } };
};

const pm: Node = async ({ state: s, ports, agent }) => {
  const i = s.intake!;
  const issue =
    s.issue ??
    (await ports.github.createIssue({
      title: i.title,
      labels: i.labels,
      body: `${s.request.source === 'telegram' ? '📱 Phone-triggered' : '🖥 CLI'} request${s.request.voice ? ' (voice, transcribed)' : ''}:\n\n> ${s.request.text}\n\nIntake: ${i.reason}\n\nOrchestrator run: \`${s.id}\``,
    }));
  s.issue = issue; // record side effects at once: a crash later in this node must not open a second issue
  s.branch ??= `${i.kind}/${issue.number}-${slugify(i.title)}`;
  s.worktree ??= await ports.git.createWorktree(s.branch, ports.config.baseBranch);
  const { branch, worktree } = s;
  const r = await agent({ role: 'pm', prompt: pmPrompt(s), cwd: worktree, readOnly: false, maxTurns: 15 });
  await ports.git.commitAll(worktree, `docs(spec): ${i.title}\n\nRefs #${issue.number}`);
  await ports.notify.send(s, `📝 Issue #${issue.number} opened: ${issue.url}\nSpec drafted on ${branch}.`);
  return { to: 'eng_review', patch: { issue, branch, worktree, specSummary: r.text.slice(-1500) } };
};

const engReview: Node = async ({ state: s, ports, agent }) => {
  const diff = await ports.git.diff(s.worktree!, ports.config.baseBranch);
  const r = await agent({
    role: 'eng_review',
    prompt: engReviewPrompt(s, diff),
    cwd: s.worktree!,
    readOnly: true,
    maxTurns: 8,
  });
  await ports.github.comment(s.issue!.number, `### Eng review (agent)\n\n${r.text}`);
  return { to: 'dev', patch: { engNotes: r.text.slice(0, 4000) } };
};

const dev: Node = async ({ state: s, ports, agent }) => {
  await agent({ role: 'dev', prompt: devPrompt(s), cwd: s.worktree!, readOnly: false, maxTurns: 60 });
  const attempt = s.devQaLoops + 1;
  await ports.git.commitAll(
    s.worktree!,
    `${s.intake!.kind}: ${s.intake!.title} (attempt ${attempt})\n\nRefs #${s.issue!.number}`,
  );
  return { to: 'qa' };
};

const qa: Node = async ({ state: s, ports, agent, note }) => {
  const checks = await ports.checks.run(s.worktree!);
  const diff = await ports.git.diff(s.worktree!, ports.config.baseBranch);
  const rt = await agent({
    role: 'redteam',
    prompt: redTeamPrompt(s, diff),
    cwd: s.worktree!,
    readOnly: true,
    maxTurns: 10,
  });
  const red = parseJson(rt.text, RedTeamReply) ?? {
    blocking: ['red-team reply was not valid JSON — rerun required'],
    advisory: [],
  };
  const failures = [...checks.failures, ...red.blocking.map((b) => `red-team: ${b}`)];
  const result = {
    passed: failures.length === 0,
    failures,
    report: `${checks.report}\n\n**Red-team:** ${red.blocking.length} blocking, ${red.advisory.length} advisory${red.advisory.length ? `\n${red.advisory.map((a) => `- ${a}`).join('\n')}` : ''}`,
  };
  if (result.passed) return { to: 'deploy_dev', patch: { qa: result } };
  const loops = s.devQaLoops + 1;
  await note(`QA failed (loop ${loops}/${s.budget.maxDevQaLoops}): ${failures.length} failure(s)`);
  if (loops >= s.budget.maxDevQaLoops) {
    return {
      to: 'escalate',
      patch: { qa: result, devQaLoops: loops, error: `QA still failing after ${loops} loops` },
    };
  }
  return { to: 'dev', patch: { qa: result, devQaLoops: loops } };
};

const deployDev: Node = async ({ state: s, ports }) => {
  await ports.git.push(s.worktree!, s.branch!);
  const pr =
    s.pr ??
    (await ports.github.createPr({
      branch: s.branch!,
      base: ports.config.baseBranch,
      title: `${s.intake!.kind}: ${s.intake!.title}`,
      labels: s.intake!.labels,
      body: prBody(s),
    }));
  s.pr = pr; // persisted even if the dispatch below fails, so a resume reuses this PR
  const devRun = await ports.github.dispatch(ports.config.devWorkflow, s.branch!, { ref: s.branch! });
  if (devRun !== 'success')
    // #96: a dispatched-but-skipped workflow deploys nothing; never report "Ready on dev" for it.
    return {
      to: 'escalate',
      patch: { pr, error: `${ports.config.devWorkflow} finished '${devRun}': nothing was deployed to dev` },
    };
  const previewUrl = ports.config.devUrl(s.branch!);
  await ports.notify.send(
    s,
    `✅ Ready on dev: ${previewUrl}\nPR: ${pr.url}\nTests: ${s.qa?.passed ? 'all green' : 'n/a'} · loops ${s.devQaLoops + 1}\nCost: ${s.usage.tokens.toLocaleString('en')} tokens, $${s.usage.usd.toFixed(2)}\nApprove prod: /approve ${s.id}`,
  );
  return { to: 'await_approval', patch: { pr, previewUrl } };
};

const awaitApproval: Node = async () => ({ to: 'deploy_prod', patch: { status: 'awaiting_approval' } });

const deployProd: Node = async ({ state: s, ports }) => {
  // Prod deploys from main only: a human merges the PR, the agent never pushes to main.
  if (!(await ports.github.isMerged(s.pr!.number))) {
    await ports.notify.send(s, `⏸ Merge ${s.pr!.url} first, then approve again.`);
    return { to: 'deploy_prod', patch: { status: 'awaiting_approval' } };
  }
  const prodRun = await ports.github.dispatch(ports.config.prodWorkflow, 'main', {
    reason: `run ${s.id} / #${s.issue!.number}`,
  });
  if (prodRun !== 'success')
    return {
      to: 'escalate',
      patch: { error: `${ports.config.prodWorkflow} finished '${prodRun}': prod was not changed` },
    };
  await ports.notify.send(
    s,
    `🚀 #${s.issue!.number} is live on prod (${ports.config.prodWorkflow}: success).`,
  );
  return { to: 'done', patch: { status: 'done' } };
};

const escalate: Node = async ({ state: s, ports }) => {
  const why = s.error ?? 'budget exhausted';
  if (s.issue)
    await ports.github.comment(
      s.issue.number,
      `### 🧑‍🚒 Escalated to a human\n\n${why}\n\n${s.qa?.report ?? ''}`,
    );
  await ports.notify.send(
    s,
    `🧑‍🚒 Escalated: ${why}. Spent ${s.usage.tokens.toLocaleString('en')} tokens / $${s.usage.usd.toFixed(2)}.`,
  );
  return { to: 'done', patch: { status: 'escalated' } };
};

export function prBody(s: RunState): string {
  return `Closes #${s.issue!.number}

Opened by the orchestrator (run \`${s.id}\`, source: ${s.request.source}${s.request.voice ? ', voice' : ''}).

## Request
> ${s.request.text}

## Spec
${s.specSummary ?? ''}

## Eng review notes
${s.engNotes ?? ''}

## QA
${s.qa?.report ?? ''}

## Cost
| Tokens | USD | Dev↔QA loops |
| --- | --- | --- |
| ${s.usage.tokens} | ${s.usage.usd.toFixed(4)} | ${s.devQaLoops + 1} |

🤖 Generated with [Claude Code](https://claude.com/claude-code)`;
}

export const NODE_IMPL: Record<Exclude<NodeName, 'done'>, Node> = {
  intake,
  reply,
  pm,
  eng_review: engReview,
  dev,
  qa,
  deploy_dev: deployDev,
  await_approval: awaitApproval,
  deploy_prod: deployProd,
  escalate,
};

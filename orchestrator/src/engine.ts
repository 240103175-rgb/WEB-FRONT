// Deterministic state-graph runner. One owner of run state (this file); nodes only return patches.
//
//   intake ──reject/clarify──▶ reply ─▶ done
//     │approve
//     ▼
//     pm ─▶ eng_review ─▶ dev ─▶ qa ──pass──▶ deploy_dev ─▶ await_approval ══human══▶ deploy_prod ─▶ done
//                          ▲      │fail & loops left
//                          └──────┘
//                                 │fail & loops exhausted, or any budget hit
//                                 ▼
//                              escalate ─▶ done
import { randomUUID } from 'node:crypto';
import { NODE_IMPL, type NodeCtx } from './nodes.ts';
import type { RunStore } from './store.ts';
import type { AgentCall, AgentResult, Budget, NodeName, Ports, RequestSource, RunState } from './types.ts';

export class BudgetExceeded extends Error {}

export const DEFAULT_BUDGET: Budget = { maxDevQaLoops: 3, maxTokens: 400_000, maxUsd: 3 };

export function newRun(request: RequestSource, budget: Budget = DEFAULT_BUDGET, now = new Date()): RunState {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:T]/g, '');
  return {
    id: `run-${stamp}-${randomUUID().slice(0, 8)}`,
    request,
    status: 'running',
    node: 'intake',
    budget,
    usage: { tokens: 0, usd: 0 },
    devQaLoops: 0,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

/** Advance a run until it finishes or waits for a human. Safe to call again after a crash (resume). */
export async function advance(
  state: RunState,
  ports: Ports,
  store: RunStore,
  maxSteps = 50,
): Promise<RunState> {
  const s = state;
  for (let step = 0; step < maxSteps && s.status === 'running' && s.node !== 'done'; step++) {
    const node = s.node as Exclude<NodeName, 'done'>;
    const t0 = Date.now();
    await store.append({ at: iso(), runId: s.id, type: 'enter', node });
    let to: NodeName;
    try {
      const r = await NODE_IMPL[node](ctxFor(s, ports, store, node));
      Object.assign(s, r.patch ?? {});
      to = r.to;
    } catch (e) {
      if (!(e instanceof BudgetExceeded)) {
        s.status = 'failed';
        s.error = e instanceof Error ? e.message : String(e);
        await store.append({ at: iso(), runId: s.id, type: 'error', node, detail: s.error });
        await persist(s, store);
        await ports.notify.send(s, `❌ ${s.id} failed at ${node}: ${s.error}`).catch(() => undefined);
        return s;
      }
      s.error = e.message;
      to = 'escalate';
    }
    s.node = to;
    await store.append({ at: iso(), runId: s.id, type: 'exit', node, to, ms: Date.now() - t0 });
    await persist(s, store);
  }
  return s;
}

/** Human approval gate (CLI or an allow-listed Telegram chat). */
export async function approve(state: RunState, ports: Ports, store: RunStore): Promise<RunState> {
  if (state.status !== 'awaiting_approval')
    throw new Error(`run ${state.id} is ${state.status}, not awaiting approval`);
  state.status = 'running';
  state.node = 'deploy_prod';
  return advance(state, ports, store);
}

function ctxFor(s: RunState, ports: Ports, store: RunStore, node: NodeName): NodeCtx {
  return {
    state: s,
    ports,
    note: (detail) => store.append({ at: iso(), runId: s.id, type: 'note', node, detail }),
    agent: async (call: AgentCall): Promise<AgentResult> => {
      assertBudget(s);
      const r = await ports.agent.run(call);
      s.usage.tokens += r.tokens;
      s.usage.usd = round(s.usage.usd + r.usd);
      await store.append({
        at: iso(),
        runId: s.id,
        type: 'usage',
        node,
        tokens: r.tokens,
        usd: r.usd,
        detail: call.role,
      });
      assertBudget(s); // a call that crossed the line still counts, but nothing else runs
      return r;
    },
  };
}

function assertBudget(s: RunState) {
  if (s.usage.tokens >= s.budget.maxTokens)
    throw new BudgetExceeded(`token budget ${s.budget.maxTokens} exhausted`);
  if (s.usage.usd >= s.budget.maxUsd) throw new BudgetExceeded(`cost budget $${s.budget.maxUsd} exhausted`);
}

async function persist(s: RunState, store: RunStore) {
  s.updatedAt = iso();
  await store.save(s);
}

const iso = () => new Date().toISOString();
const round = (n: number) => Math.round(n * 1e6) / 1e6;

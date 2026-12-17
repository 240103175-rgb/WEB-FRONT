import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseClaudeJson, tokensOf } from '../src/adapters.ts';
import { advance, approve, newRun } from '../src/engine.ts';
import { FakeChecks, fakePorts, ScriptedAgent } from '../src/fakes.ts';
import { finopsMarkdown, summarize } from '../src/finops.ts';
import { FileStore, MemoryStore } from '../src/store.ts';
import type { RequestSource } from '../src/types.ts';

const cli: RequestSource = { text: 'Let sellers add a note to an order', source: 'cli' };

async function runWith(
  ports: ReturnType<typeof fakePorts>,
  req: RequestSource = cli,
  budget?: Parameters<typeof newRun>[1],
) {
  const store = new MemoryStore();
  const s = newRun(req, budget);
  return { s: await advance(s, ports, store), store };
}

describe('graph: happy path', () => {
  it('intake → pm → eng_review → dev → qa → deploy_dev, then waits for a human', async () => {
    const p = fakePorts();
    const { s, store } = await runWith(p);
    expect(s.status).toBe('awaiting_approval');
    const path = store.log.filter((e) => e.type === 'exit').map((e) => e.node);
    expect(path).toEqual(['intake', 'pm', 'eng_review', 'dev', 'qa', 'deploy_dev', 'await_approval']);
    expect(p.github.issues[0]?.labels).toEqual(['ai-agent', 'backend', 'feature']);
    expect(s.branch).toBe('feat/101-add-order-notes-field');
    expect(p.git.pushed).toEqual([s.branch]);
    expect(p.github.prs[0]?.body).toContain('Closes #101');
    expect(p.github.prs[0]?.body).toContain('| Tokens | USD |');
    expect(p.github.dispatches).toEqual([{ workflow: 'deploy-dev.yml', ref: s.branch }]);
    expect(p.notify.sent.at(-1)).toContain('https://dev.silteme.kz');
    expect(p.git.commits.every((c) => c.includes('Refs #101'))).toBe(true);
  });

  it('prod promotion needs the PR merged by a human; the agent only deploys main', async () => {
    const p = fakePorts();
    const store = new MemoryStore();
    const s = await advance(newRun(cli), p, store);
    const notYet = await approve(s, p, store);
    expect(notYet.status).toBe('awaiting_approval');
    expect(p.notify.sent.at(-1)).toContain('Merge');
    p.github.merged = true;
    const done = await approve(notYet, p, store);
    expect(done.status).toBe('done');
    expect(p.github.dispatches.at(-1)).toEqual({ workflow: 'deploy-prod.yml', ref: 'main' });
  });
});

describe('graph: deploy must really happen (#96)', () => {
  it('a skipped deploy-dev workflow escalates instead of reporting "Ready on dev"', async () => {
    const p = fakePorts();
    p.github.conclusion = 'skipped';
    const { s } = await runWith(p);
    expect(s.status).toBe('escalated');
    expect(s.error).toContain('skipped');
    expect(p.notify.sent.some((m) => m.includes('Ready on dev'))).toBe(false);
    expect(s.pr).toBeTruthy(); // the PR is kept so a human can deploy it
  });

  it('a failed prod workflow is not reported as promoted', async () => {
    const p = fakePorts();
    const store = new MemoryStore();
    const s = await advance(newRun(cli), p, store);
    p.github.merged = true;
    p.github.conclusion = 'failure';
    const after = await approve(s, p, store);
    expect(after.status).toBe('escalated');
    expect(p.notify.sent.some((m) => m.includes('Promoting'))).toBe(false);
  });
});

describe('graph: intake gate', () => {
  it('rejects low-value requests before spending dev tokens', async () => {
    const agent = new ScriptedAgent({
      intake: () => ({
        text: '{"decision":"reject","reason":"Out of scope: we do not build a social feed","title":"Social feed","kind":"feat","labels":[]}',
      }),
    });
    const p = fakePorts({ agent });
    const { s } = await runWith(p);
    expect(s.status).toBe('rejected');
    expect(p.github.issues).toHaveLength(0);
    expect(agent.calls.map((c) => c.role)).toEqual(['intake']);
    expect(p.notify.sent[0]).toContain('Out of scope');
  });

  it('asks to clarify when the model reply is not valid JSON', async () => {
    const p = fakePorts({
      agent: new ScriptedAgent({ intake: () => ({ text: 'Sure! I think this is great.' }) }),
    });
    const { s } = await runWith(p);
    expect(s.status).toBe('clarify');
  });

  it('labels phone requests phone-triggered and filters unknown labels', async () => {
    const agent = new ScriptedAgent({
      intake: () => ({
        text: '{"decision":"approve","reason":"ok","title":"Fix ₸ rounding","kind":"fix","labels":["frontend","rm-rf"]}',
      }),
    });
    const p = fakePorts({ agent });
    await runWith(p, { text: 'тиын дұрыс емес', source: 'telegram', chatId: 42, voice: true });
    expect(p.github.issues[0]?.labels).toEqual(['ai-agent', 'bug', 'frontend', 'phone-triggered']);
    expect(p.github.issues[0]?.body).toContain('voice');
  });

  it('bug fixes tell the dev agent to write a failing regression test first (TDD loop)', async () => {
    const agent = new ScriptedAgent({
      intake: () => ({
        text: '{"decision":"approve","reason":"ok","title":"Fix slot overlap","kind":"fix","labels":[]}',
      }),
    });
    await runWith(fakePorts({ agent }));
    const dev = agent.calls.find((c) => c.role === 'dev');
    expect(dev?.prompt).toMatch(/FIRST write a failing regression test/);
    expect(dev?.readOnly).toBe(false);
    expect(agent.calls.filter((c) => c.role !== 'dev' && c.role !== 'pm').every((c) => c.readOnly)).toBe(
      true,
    );
  });
});

describe('graph: Dev ↔ QA loop and budgets', () => {
  it('QA failure loops back to dev with the failures, then ships', async () => {
    const agent = new ScriptedAgent();
    const p = fakePorts({ agent, checks: new FakeChecks([false, true]) });
    const { s } = await runWith(p);
    expect(s.status).toBe('awaiting_approval');
    expect(s.devQaLoops).toBe(1);
    const devCalls = agent.calls.filter((c) => c.role === 'dev');
    expect(devCalls).toHaveLength(2);
    expect(devCalls[1]?.prompt).toContain('expected 422, received 500');
  });

  it('escalates to a human after 3 failing loops; nothing is pushed', async () => {
    const p = fakePorts({ checks: new FakeChecks([false]) });
    const { s } = await runWith(p);
    expect(s.status).toBe('escalated');
    expect(s.devQaLoops).toBe(3);
    expect(p.git.pushed).toHaveLength(0);
    expect(p.github.prs).toHaveLength(0);
    expect(p.github.comments.at(-1)?.body).toContain('Escalated');
  });

  it('a blocking red-team finding fails QA even when every check is green', async () => {
    const agent = new ScriptedAgent({
      redteam: (_c, n) => ({
        text:
          n === 1
            ? '{"blocking":["me.ts:40 — IDOR on order id — scope by pageId"],"advisory":[]}'
            : '{"blocking":[]}',
      }),
    });
    const p = fakePorts({ agent });
    const { s } = await runWith(p);
    expect(s.devQaLoops).toBe(1);
    expect(agent.calls.filter((c) => c.role === 'dev')[1]?.prompt).toContain('IDOR');
  });

  it('hard cost budget stops the run and escalates', async () => {
    const p = fakePorts({ agent: new ScriptedAgent({ dev: () => ({ usd: 2.5 }) }) });
    const { s } = await runWith(p, cli, { maxDevQaLoops: 3, maxTokens: 1e9, maxUsd: 1 });
    expect(s.status).toBe('escalated');
    expect(s.error).toMatch(/cost budget/);
    expect(p.github.prs).toHaveLength(0);
  });

  it('hard token budget is enforced before the next call', async () => {
    const agent = new ScriptedAgent({ pm: () => ({ tokens: 500_000 }) });
    const { s } = await runWith(fakePorts({ agent }));
    expect(s.status).toBe('escalated');
    expect(agent.calls.map((c) => c.role)).toEqual(['intake', 'pm']);
  });
});

describe('durability', () => {
  it('a crash mid-run is resumable and does not duplicate the issue', async () => {
    const p = fakePorts();
    const real = p.github.dispatch.bind(p.github);
    let fail = true;
    p.github.dispatch = async (w: string, r: string, i: Record<string, string> = {}) => {
      if (fail) {
        fail = false;
        throw new Error('GitHub 502');
      }
      return real(w, r, i);
    };
    const store = new MemoryStore();
    const first = await advance(newRun(cli), p, store);
    expect(first.status).toBe('failed');
    expect(first.node).toBe('deploy_dev');
    const reloaded = (await store.load(first.id))!;
    reloaded.status = 'running';
    const done = await advance(reloaded, p, store);
    expect(done.status).toBe('awaiting_approval');
    expect(p.github.issues).toHaveLength(1);
    expect(p.github.prs).toHaveLength(1); // PR from the first attempt is reused
  });

  it('FileStore persists state atomically and an append-only trace', async () => {
    const store = new FileStore(mkdtempSync(join(tmpdir(), 'orch-')));
    const s = await advance(newRun(cli), fakePorts(), store);
    const loaded = await store.load(s.id);
    expect(loaded?.status).toBe('awaiting_approval');
    const ev = await store.events(s.id);
    expect(ev.filter((e) => e.type === 'usage').map((e) => e.detail)).toEqual([
      'intake',
      'pm',
      'eng_review',
      'dev',
      'redteam',
    ]);
    expect(ev.every((e) => e.runId === s.id)).toBe(true);
    expect(await store.load('../etc')).toBeNull(); // traversal ids never reach the filesystem
    await expect(store.save({ ...s, id: '../x' })).rejects.toThrow('bad run id');
  });
});

describe('FinOps', () => {
  it('charges all spend (including escalated runs) to shipped features', async () => {
    const store = new MemoryStore();
    await advance(newRun(cli), fakePorts(), store);
    await advance(newRun(cli), fakePorts({ checks: new FakeChecks([false]) }), store);
    const runs = await store.list();
    const sum = summarize(runs, store.log);
    expect(sum.shipped).toBe(1);
    expect(sum.escalated).toBe(1);
    expect(sum.usdPerFeature).toBeCloseTo(sum.totalUsd, 6);
    expect(finopsMarkdown(runs, store.log, 'test')).toContain('$/feature');
  });
});

describe('Claude Code adapter parsing', () => {
  it('reads cost and tokens from `claude -p --output-format json`', () => {
    const j = parseClaudeJson(
      'noise\n{"result":"ok","total_cost_usd":0.12,"usage":{"input_tokens":10,"output_tokens":5,"cache_read_input_tokens":100}}',
    );
    expect(j?.result).toBe('ok');
    expect(tokensOf(j!)).toBe(115);
    expect(parseClaudeJson('not json')).toBeNull();
  });
});

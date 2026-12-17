// Durable run state: state.json (atomic replace) + events.jsonl (append-only trace) per run.
import { appendFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunEvent, RunState } from './types.ts';

export interface RunStore {
  save(state: RunState): Promise<void>;
  append(event: RunEvent): Promise<void>;
  load(id: string): Promise<RunState | null>;
  events(id: string): Promise<RunEvent[]>;
  list(): Promise<RunState[]>;
}

export class FileStore implements RunStore {
  constructor(private readonly dir: string) {}

  private runDir(id: string): string {
    if (!/^[\w-]+$/.test(id)) throw new Error(`bad run id ${id}`);
    return join(this.dir, id);
  }

  async save(state: RunState): Promise<void> {
    const d = this.runDir(state.id);
    await mkdir(d, { recursive: true });
    const tmp = join(d, 'state.json.tmp');
    await writeFile(tmp, JSON.stringify(state, null, 2));
    await rename(tmp, join(d, 'state.json')); // a crash never leaves a half-written state
  }

  async append(event: RunEvent): Promise<void> {
    const d = this.runDir(event.runId);
    await mkdir(d, { recursive: true });
    await appendFile(join(d, 'events.jsonl'), `${JSON.stringify(event)}\n`);
  }

  async load(id: string): Promise<RunState | null> {
    try {
      return JSON.parse(await readFile(join(this.runDir(id), 'state.json'), 'utf8')) as RunState;
    } catch {
      return null;
    }
  }

  async events(id: string): Promise<RunEvent[]> {
    try {
      const raw = await readFile(join(this.runDir(id), 'events.jsonl'), 'utf8');
      return raw
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as RunEvent);
    } catch {
      return [];
    }
  }

  async list(): Promise<RunState[]> {
    const ids = await readdir(this.dir).catch(() => [] as string[]);
    const states = await Promise.all(ids.map((id) => this.load(id)));
    return states
      .filter((s): s is RunState => s !== null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}

/** In-memory store for tests. */
export class MemoryStore implements RunStore {
  readonly states = new Map<string, RunState>();
  readonly log: RunEvent[] = [];
  async save(state: RunState) {
    this.states.set(state.id, structuredClone(state));
  }
  async append(event: RunEvent) {
    this.log.push(event);
  }
  async load(id: string) {
    const s = this.states.get(id);
    return s ? structuredClone(s) : null;
  }
  async events(id: string) {
    return this.log.filter((e) => e.runId === id);
  }
  async list() {
    return [...this.states.values()];
  }
}

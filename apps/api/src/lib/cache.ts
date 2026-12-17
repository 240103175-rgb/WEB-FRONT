// Cache + event buffer abstraction: Redis in dev/prod, in-memory in unit/integration tests.
import type { Redis } from 'ioredis';

export interface Cache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(...keys: string[]): Promise<void>;
  /** Fixed-window counter used for per-route rate limits on hot public endpoints. */
  incr(key: string, ttlSeconds: number): Promise<number>;
  /** Append-only buffer for click/view events (flushed in batches by the worker). */
  pushEvents(stream: string, events: string[]): Promise<void>;
  takeEvents(stream: string, max: number): Promise<string[]>;
}

export class MemoryCache implements Cache {
  private readonly store = new Map<string, { v: string; exp: number }>();
  private readonly lists = new Map<string, string[]>();
  async get(key: string) {
    const hit = this.store.get(key);
    if (!hit) return null;
    if (hit.exp < Date.now()) {
      this.store.delete(key);
      return null;
    }
    return hit.v;
  }
  async set(key: string, value: string, ttlSeconds: number) {
    this.store.set(key, { v: value, exp: Date.now() + ttlSeconds * 1000 });
  }
  async del(...keys: string[]) {
    for (const k of keys) this.store.delete(k);
  }
  async incr(key: string, ttlSeconds: number) {
    const cur = Number((await this.get(key)) ?? 0) + 1;
    const hit = this.store.get(key);
    this.store.set(key, { v: String(cur), exp: hit?.exp ?? Date.now() + ttlSeconds * 1000 });
    return cur;
  }
  async pushEvents(stream: string, events: string[]) {
    const l = this.lists.get(stream) ?? [];
    l.push(...events);
    this.lists.set(stream, l);
  }
  async takeEvents(stream: string, max: number) {
    const l = this.lists.get(stream) ?? [];
    return l.splice(0, max);
  }
}

export class RedisCache implements Cache {
  constructor(private readonly redis: Redis) {}
  get(key: string) {
    return this.redis.get(key);
  }
  async set(key: string, value: string, ttlSeconds: number) {
    await this.redis.set(key, value, 'EX', ttlSeconds);
  }
  async del(...keys: string[]) {
    if (keys.length) await this.redis.del(...keys);
  }
  async incr(key: string, ttlSeconds: number) {
    const [[, n]] = (await this.redis.multi().incr(key).expire(key, ttlSeconds, 'NX').exec()) as [
      [unknown, number],
    ];
    return n;
  }
  async pushEvents(stream: string, events: string[]) {
    if (events.length) await this.redis.rpush(stream, ...events);
  }
  async takeEvents(stream: string, max: number) {
    return (await this.redis.lpop(stream, max)) ?? [];
  }
}

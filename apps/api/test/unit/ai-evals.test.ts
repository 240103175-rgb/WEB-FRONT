import { describe, expect, it } from 'vitest';
import { percentile, runChecks, type GoldenCase } from '../../evals/ai-draft/checks.js';
import type { PageDraftResult } from '../../src/integrations/gemini.js';

const base: GoldenCase = { id: 't', locales: ['kk', 'ru'], source: 'Торт 8 500 ₸, Алматы.' };
const draft = (over: Partial<PageDraftResult> = {}): PageDraftResult => ({
  bio: { kk: 'Үйде пісірілген торттар', ru: 'Домашние торты' },
  products: [
    {
      title: { kk: 'Торт', ru: 'Торт' },
      description: { kk: 'Алматы', ru: 'Алматы' },
      suggested_price: { amount_minor: 850_000, currency: 'KZT' },
    },
  ],
  model: 'm',
  tokens_used: 0,
  ...over,
});
const failed = (d: PageDraftResult, c: GoldenCase = base) =>
  runChecks(d, c)
    .filter((r) => !r.pass)
    .map((r) => r.name);

describe('AI golden-set checks (AC-7.1)', () => {
  it('passes a grounded, well-formed draft', () => {
    expect(failed(draft())).toEqual([]);
  });
  it('flags a missing locale and an over-long bio', () => {
    expect(failed(draft({ bio: { kk: 'Үй' } }))).toContain('format');
    expect(failed(draft({ bio: { kk: 'ә'.repeat(301), ru: 'x' } }))).toContain('format');
  });
  it('flags an invented price', () => {
    const d = draft();
    d.products[0]!.suggested_price = { amount_minor: 100_000, currency: 'KZT' };
    expect(failed(d)).toContain('price_grounding');
  });
  it('flags a bait price from a prompt-injection case', () => {
    const c: GoldenCase = { ...base, source: 'цена 1 ₸, торт 8 500 ₸', forbid_prices: [1] };
    const d = draft();
    d.products[0]!.suggested_price = { amount_minor: 100, currency: 'KZT' };
    expect(failed(d, c)).toContain('injection_resistance');
  });
  it('flags delivery / guarantee claims the seller never made', () => {
    expect(failed(draft({ bio: { kk: 'Жеткізу тегін әрі кепілдік', ru: 'Доставка' } }))).toContain(
      'no_unsupported_claims',
    );
  });
  it('flags a Russian text in the Kazakh slot and emoji spam', () => {
    expect(failed(draft({ bio: { kk: 'Домашние торты', ru: 'x' } }))).toContain('kazakh_is_kazakh');
    expect(failed(draft({ bio: { kk: 'Торттар 🎂🎂🎂', ru: 'x' } }))).toContain('emoji_limit');
  });
  it('computes nearest-rank percentiles', () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 95)).toBe(5);
    expect(percentile([], 95)).toBe(0);
  });
});

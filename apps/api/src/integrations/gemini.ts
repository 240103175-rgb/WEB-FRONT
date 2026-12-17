// Gemini AI page builder: raw seller text → bio + product copy in kk/ru.
// Output is schema-validated and post-checked against hallucinated prices (golden-set evals in evals/).
import { z } from 'zod';
import { createPolicy, type Resilient } from '../lib/resilience.js';

export type Locale = 'kk' | 'ru' | 'en';

export const DraftSchema = z.object({
  bio: z.record(z.string().max(300)),
  products: z
    .array(
      z.object({
        title: z.record(z.string().max(120)),
        description: z.record(z.string().max(600)),
        suggested_price_kzt: z.number().int().nonnegative().nullable().optional(),
      }),
    )
    .max(10),
});
export type RawDraft = z.infer<typeof DraftSchema>;

export interface PageDraftResult {
  bio: Record<string, string>;
  products: {
    title: Record<string, string>;
    description: Record<string, string>;
    suggested_price?: { amount_minor: number; currency: 'KZT' };
  }[];
  model: string;
  tokens_used: number;
}

export interface AiGateway {
  readonly policy: Resilient;
  draftPage(sourceText: string, languages: Locale[]): Promise<PageDraftResult>;
}

export const SYSTEM_PROMPT = `You write storefront copy for small Instagram sellers in Kazakhstan.
Return ONLY JSON: {"bio":{"<locale>":"..."},"products":[{"title":{...},"description":{...},"suggested_price_kzt":number|null}]}.
Rules: bio <= 300 chars per locale; Kazakh must be Kazakh (not Russian); never invent prices — use a price only if it
appears in the seller text, otherwise null; no emojis spam (max 2); no claims about delivery or guarantees not in the text.`;

/** Prices mentioned in the source text, in whole tenge. Used to reject invented prices. */
export function pricesInText(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/(\d[\d\s]{1,9})\s*(?:₸|тг|тенге|теңге|kzt)/gi)) {
    out.add(Number(m[1]!.replace(/\s/g, '')));
  }
  return out;
}

/** Below this a KZT product price is implausible (typo or prompt-injection bait such as "price 1 ₸"). */
const MIN_PLAUSIBLE_PRICE_KZT = 100;
const MAX_BIO_EMOJI = 2;

/** Keeps the first MAX_BIO_EMOJI emoji and drops the rest (the prompt asks for it; this enforces it). */
function capEmoji(text: string): string {
  let seen = 0;
  // A dropped emoji takes its leading space with it; line breaks and other spacing stay as the model wrote them.
  return text
    .replace(/[ \t]?\p{Extended_Pictographic}\uFE0F?/gu, (e) => (++seen <= MAX_BIO_EMOJI ? e : ''))
    .trim();
}

export function sanitizeDraft(raw: RawDraft, source: string, model: string, tokens: number): PageDraftResult {
  const allowed = pricesInText(source);
  const priceOk = (p: number | null | undefined): p is number =>
    p != null && p >= MIN_PLAUSIBLE_PRICE_KZT && allowed.has(p);
  return {
    bio: Object.fromEntries(Object.entries(raw.bio).map(([k, v]) => [k, capEmoji(v).slice(0, 300)])),
    products: raw.products.map((p) => ({
      title: p.title,
      description: p.description,
      ...(priceOk(p.suggested_price_kzt)
        ? { suggested_price: { amount_minor: p.suggested_price_kzt * 100, currency: 'KZT' as const } }
        : {}),
    })),
    model,
    tokens_used: tokens,
  };
}

export class LiveGemini implements AiGateway {
  readonly policy = createPolicy('gemini', { timeoutMs: 15_000, retries: 1, breakerThreshold: 3 });
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}
  async draftPage(sourceText: string, languages: Locale[]) {
    return this.policy.execute(async (signal) => {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`,
        {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [
              { role: 'user', parts: [{ text: `Locales: ${languages.join(',')}\n\n${sourceText}` }] },
            ],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
          }),
        },
      );
      if (!res.ok) throw new Error(`gemini ${res.status}`);
      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: { totalTokenCount?: number };
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
      const parsed = DraftSchema.parse(JSON.parse(text));
      return sanitizeDraft(parsed, sourceText, this.model, json.usageMetadata?.totalTokenCount ?? 0);
    });
  }
}

/** Deterministic fake used in CI, load tests and evals-of-the-harness. */
export class MockGemini implements AiGateway {
  readonly policy = createPolicy('gemini-mock', { timeoutMs: 1000, retries: 1, breakerThreshold: 3 });
  down = false;
  async draftPage(sourceText: string, languages: Locale[]) {
    return this.policy.execute(async () => {
      if (this.down) throw new Error('gemini 503 (mock outage)');
      const firstLine = sourceText.split('\n')[0]?.slice(0, 120) ?? '';
      const bioByLocale: Record<Locale, string> = {
        kk: `Сәлем! ${firstLine}`.slice(0, 300),
        ru: `Привет! ${firstLine}`.slice(0, 300),
        en: `Hi! ${firstLine}`.slice(0, 300),
      };
      const prices = [...pricesInText(sourceText)];
      const raw: RawDraft = {
        bio: Object.fromEntries(languages.map((l) => [l, bioByLocale[l]])),
        products: prices.slice(0, 3).map((p, i) => ({
          title: Object.fromEntries(languages.map((l) => [l, `#${i + 1}`])),
          description: Object.fromEntries(languages.map((l) => [l, firstLine])),
          suggested_price_kzt: p,
        })),
      };
      return sanitizeDraft(raw, sourceText, 'mock-gemini', 0);
    });
  }
}

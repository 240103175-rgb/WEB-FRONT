// Telegram Bot API: seller notifications with inline actions + Login Widget verification.
import { createHash, createHmac } from 'node:crypto';
import { safeEqual } from '../lib/crypto.js';
import { createPolicy, type Resilient } from '../lib/resilience.js';

export type InlineButton = { text: string; callback_data: string };

export interface TelegramGateway {
  readonly policy: Resilient;
  sendMessage(chatId: number, text: string, buttons?: InlineButton[][]): Promise<void>;
  answerCallback(callbackId: string, text: string): Promise<void>;
}

/** https://core.telegram.org/widgets/login#checking-authorization */
export function verifyTelegramLogin(
  payload: Record<string, string | number | undefined>,
  botToken: string,
  maxAgeSec = 86_400,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  const { hash, ...rest } = payload;
  if (typeof hash !== 'string') return false;
  const dataCheck = Object.keys(rest)
    .filter((k) => rest[k] !== undefined && k !== 'ref')
    .sort()
    .map((k) => `${k}=${rest[k]}`)
    .join('\n');
  const secret = createHash('sha256').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(dataCheck).digest('hex');
  const fresh = nowSec - Number(rest.auth_date ?? 0) <= maxAgeSec;
  return fresh && safeEqual(expected, hash);
}

export function signTelegramLogin(
  data: Record<string, string | number>,
  botToken: string,
): Record<string, string | number> {
  const dataCheck = Object.keys(data)
    .sort()
    .map((k) => `${k}=${data[k]}`)
    .join('\n');
  const secret = createHash('sha256').update(botToken).digest();
  return { ...data, hash: createHmac('sha256', secret).update(dataCheck).digest('hex') };
}

export class LiveTelegram implements TelegramGateway {
  readonly policy = createPolicy('telegram', { timeoutMs: 5000, retries: 3 });
  constructor(private readonly token: string) {}
  private async call(method: string, body: unknown) {
    await this.policy.execute(async (signal) => {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status >= 500 || res.status === 429) throw new Error(`telegram ${res.status}`);
    });
  }
  sendMessage(chatId: number, text: string, buttons?: InlineButton[][]) {
    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: buttons ? { inline_keyboard: buttons } : undefined,
    });
  }
  answerCallback(callbackId: string, text: string) {
    return this.call('answerCallbackQuery', { callback_query_id: callbackId, text });
  }
}

export class MockTelegram implements TelegramGateway {
  readonly policy = createPolicy('telegram-mock', { timeoutMs: 1000, retries: 1 });
  readonly sent: { chatId: number; text: string; buttons?: InlineButton[][] }[] = [];
  readonly answers: { id: string; text: string }[] = [];
  async sendMessage(chatId: number, text: string, buttons?: InlineButton[][]) {
    this.sent.push({ chatId, text, buttons });
  }
  async answerCallback(id: string, text: string) {
    this.answers.push({ id, text });
  }
}

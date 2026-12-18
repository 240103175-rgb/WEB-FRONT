import { describe, expect, it } from 'vitest';
import { telegramBot } from './telegram';

describe('telegramBot', () => {
  it("defaults to the team's bot, whose BotFather domain is silteme.org.kz (#102)", () => {
    expect(telegramBot({})).toBe('sdusilteme_bot');
  });

  it('can be overridden at build time', () => {
    expect(telegramBot({ NEXT_PUBLIC_TELEGRAM_BOT: 'other_bot' })).toBe('other_bot');
  });

  it('ignores an empty override', () => {
    expect(telegramBot({ NEXT_PUBLIC_TELEGRAM_BOT: '' })).toBe('sdusilteme_bot');
  });
});

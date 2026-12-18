// Bot behind the Telegram Login Widget. Its BotFather domain must match the site's domain,
// or Telegram renders "Bot domain invalid" instead of the button.
export const DEFAULT_TELEGRAM_BOT = 'sdusilteme_bot';

export function telegramBot(env: Record<string, string | undefined> = process.env): string {
  return env.NEXT_PUBLIC_TELEGRAM_BOT || DEFAULT_TELEGRAM_BOT;
}

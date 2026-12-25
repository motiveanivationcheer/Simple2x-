export const DEFAULT_TELEGRAM_COMMUNITY_URL = 'https://t.me/+1qH5tDsEdw5hYTk0';
export const DEFAULT_WHATSAPP_COMMUNITY_URL =
  'https://chat.whatsapp.com/EtpVUlTyMOVCmtLMLYRb3r?s=sh&p=a&iam=2';

const TELEGRAM_ALLOWED_HOSTS = new Set([
  't.me',
  'www.t.me',
  'telegram.me',
  'www.telegram.me',
  'telegram.dog',
  'www.telegram.dog',
]);

const WHATSAPP_ALLOWED_HOSTS = new Set([
  'chat.whatsapp.com',
  'wa.me',
  'whatsapp.com',
  'www.whatsapp.com',
  'api.whatsapp.com',
]);

export function validateCommunityUrl(
  rawUrl: string,
  platform: 'telegram' | 'whatsapp'
): { valid: boolean; url?: string; error?: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      error: `${platform === 'telegram' ? 'Telegram' : 'WhatsApp'} invitation URL is required.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: `Enter a valid https:// ${platform === 'telegram' ? 'Telegram' : 'WhatsApp'} invitation URL.`,
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: `${platform === 'telegram' ? 'Telegram' : 'WhatsApp'} invitation URL must use HTTPS.`,
    };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Invitation URL must not contain embedded credentials.' };
  }

  const host = parsed.hostname.toLowerCase();
  const allowed = platform === 'telegram' ? TELEGRAM_ALLOWED_HOSTS : WHATSAPP_ALLOWED_HOSTS;
  if (!allowed.has(host)) {
    return {
      valid: false,
      error:
        platform === 'telegram'
          ? 'Telegram link must use an official t.me or telegram.me domain.'
          : 'WhatsApp link must use an official chat.whatsapp.com, wa.me, or whatsapp.com domain.',
    };
  }

  if (!parsed.pathname || parsed.pathname === '/') {
    return {
      valid: false,
      error: `Provide the complete ${platform === 'telegram' ? 'Telegram' : 'WhatsApp'} group invitation path.`,
    };
  }

  return { valid: true, url: parsed.toString() };
}

export function getSafeCommunityHref(
  rawUrl: string | null | undefined,
  platform: 'telegram' | 'whatsapp'
): string {
  const fallback =
    platform === 'telegram' ? DEFAULT_TELEGRAM_COMMUNITY_URL : DEFAULT_WHATSAPP_COMMUNITY_URL;
  if (!rawUrl) return fallback;
  const check = validateCommunityUrl(rawUrl, platform);
  return check.valid && check.url ? check.url : fallback;
}

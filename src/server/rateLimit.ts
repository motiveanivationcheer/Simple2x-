// Lightweight sliding-window rate limiter for Cloudflare Workers & Node dev middleware

const BUCKET_LIMIT = 5000;
const buckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (buckets.size > BUCKET_LIMIT) {
    for (const [k, timestamps] of buckets.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] < cutoff) {
        buckets.delete(k);
      }
    }
  }

  const prev = (buckets.get(key) || []).filter((ts) => ts > cutoff);
  if (prev.length >= maxRequests) {
    const oldest = prev[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, prev);
    return { allowed: false, retryAfterSec };
  }

  prev.push(now);
  buckets.set(key, prev);
  return { allowed: true, retryAfterSec: 0 };
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  );
}

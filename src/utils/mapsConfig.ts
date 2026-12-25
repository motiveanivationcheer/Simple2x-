export const GMP_QUOTA_EVENT = 'gmp-quota-exceeded';

export const GMP_QUOTA_DOCS_URL =
  'https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors';

export function getGoogleMapsApiKey(): string {
  if (typeof window !== 'undefined') {
    const cfg = (window as any).__TRADE_CONFIG__ || (window as any).__INTERCOOLER_CONFIG__;
    if (cfg?.googleMapsApiKey && String(cfg.googleMapsApiKey).trim()) {
      return String(cfg.googleMapsApiKey).trim();
    }
  }
  const viteKey = (import.meta as any)?.env?.VITE_GOOGLE_MAPS_API_KEY;
  return viteKey ? String(viteKey).trim() : '';
}

export function dispatchGmpQuotaExceeded(): void {
  if (typeof window === 'undefined') return;
  (window as any).__GMP_QUOTA_EXCEEDED__ = true;
  window.dispatchEvent(new CustomEvent(GMP_QUOTA_EVENT));
}

let listenersInstalled = false;

export function installGmpQuotaDefenseListeners(): void {
  if (typeof window === 'undefined' || listenersInstalled) return;
  listenersInstalled = true;

  const prevAuthFailure = (window as any).gm_authFailure;
  (window as any).gm_authFailure = () => {
    dispatchGmpQuotaExceeded();
    if (typeof prevAuthFailure === 'function') {
      try {
        prevAuthFailure();
      } catch {}
    }
  };

  const origError = console.error;
  console.error = (...args: any[]) => {
    try {
      const joined = args
        .map((a) => {
          try {
            if (typeof a === 'string') return a;
            if (a && typeof a === 'object' && 'message' in a) return String((a as any).message || '');
            return String(a ?? '');
          } catch {
            return '';
          }
        })
        .join(' ');
      if (
        joined.includes('OverQuotaMapError') ||
        joined.includes('QuotaExceededError') ||
        joined.includes('RESOURCE_EXHAUSTED')
      ) {
        dispatchGmpQuotaExceeded();
      }
    } catch {}
    return origError.apply(console, args);
  };
}

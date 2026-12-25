export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 12000
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const extSignal = init.signal;
  const onAbort = () => controller.abort();

  if (extSignal) {
    if (extSignal.aborted) {
      controller.abort();
    } else {
      extSignal.addEventListener('abort', onAbort, { once: true });
    }
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (extSignal) {
      extSignal.removeEventListener('abort', onAbort);
    }
  }
}

export const PROVIDER_STATUS_TIMEOUT_MS = 75_000;
export const PROVIDER_STATUS_ATTEMPT_MS = 12_000;
export const PROVIDER_STATUS_RETRY_MS = 2_500;
export const PROVIDER_STATUS_WAKE_NOTICE_MS = 6_000;

type ProviderFetch = (input: string, init?: RequestInit) => Promise<Response>;
type ProviderSleep = (ms: number, signal: AbortSignal) => Promise<void>;

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal.aborted) { resolve(); return; }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

async function fetchAttempt(
  fetcher: ProviderFetch,
  url: string,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<Response> {
  const attempt = new AbortController();
  const abortAttempt = () => attempt.abort();
  signal.addEventListener('abort', abortAttempt, { once: true });
  const timer = setTimeout(() => attempt.abort(), Math.max(1, timeoutMs));
  try {
    return await fetcher(url, {
      signal: attempt.signal,
      headers: { Accept: 'application/json' },
      credentials: 'include',
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abortAttempt);
  }
}

/**
 * Render free services can return a temporary HTML wake page before the API is
 * ready. Keep polling until the endpoint returns the provider JSON contract,
 * while preserving a hard deadline and an external cancellation signal.
 */
export async function fetchProviderStatus(
  url: string,
  options: {
    signal: AbortSignal;
    fetcher?: ProviderFetch;
    now?: () => number;
    sleep?: ProviderSleep;
  },
): Promise<{ providers: unknown[]; nativeEnabled?: unknown }> {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? wait;
  const deadline = now() + PROVIDER_STATUS_TIMEOUT_MS;

  while (!options.signal.aborted && now() < deadline) {
    const remaining = Math.max(1, deadline - now());
    try {
      const response = await fetchAttempt(
        fetcher,
        url,
        options.signal,
        Math.min(PROVIDER_STATUS_ATTEMPT_MS, remaining),
      );
      if (response.ok) {
        const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
        if (contentType.includes('application/json')) {
          const payload: unknown = await response.json();
          if (payload && typeof payload === 'object' && Array.isArray((payload as { providers?: unknown }).providers)) {
            return payload as { providers: unknown[]; nativeEnabled?: unknown };
          }
        }
      }
    } catch {
      if (options.signal.aborted) break;
    }
    if (!options.signal.aborted && now() < deadline) {
      await sleep(Math.min(PROVIDER_STATUS_RETRY_MS, Math.max(1, deadline - now())), options.signal);
    }
  }

  if (options.signal.aborted) throw new Error('provider_status_aborted');
  throw new Error('provider_status_unavailable');
}

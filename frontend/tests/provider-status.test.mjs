import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchProviderStatus,
  PROVIDER_STATUS_ATTEMPT_MS,
  PROVIDER_STATUS_RETRY_MS,
  PROVIDER_STATUS_TIMEOUT_MS,
  PROVIDER_STATUS_WAKE_NOTICE_MS,
} from '../src/provider-status.ts';

test('provider status retries Render wake HTML and transient failures until valid JSON arrives', async () => {
  let now = 0;
  let calls = 0;
  const controller = new AbortController();
  const fetcher = async () => {
    calls += 1;
    if (calls === 1) return new Response('<html>APPLICATION LOADING</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (calls === 2) return new Response(JSON.stringify({ detail: 'starting' }), { status: 503, headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ providers: [{ id: 'apple', enabled: true }], nativeEnabled: true }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  };
  const payload = await fetchProviderStatus('https://identity.example/api/auth/providers', {
    signal: controller.signal,
    fetcher,
    now: () => now,
    sleep: async ms => { now += ms; },
  });
  assert.equal(calls, 3);
  assert.equal(payload.nativeEnabled, true);
  assert.deepEqual(payload.providers, [{ id: 'apple', enabled: true }]);
});

test('provider polling has a long cold-start deadline, bounded attempts and visible wake notice', () => {
  assert.equal(PROVIDER_STATUS_TIMEOUT_MS, 75_000);
  assert.equal(PROVIDER_STATUS_ATTEMPT_MS, 12_000);
  assert.equal(PROVIDER_STATUS_RETRY_MS, 2_500);
  assert.equal(PROVIDER_STATUS_WAKE_NOTICE_MS, 6_000);
});

test('provider polling stops when the caller revokes the request', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    fetchProviderStatus('https://identity.example/api/auth/providers', { signal: controller.signal }),
    /provider_status_aborted/,
  );
});

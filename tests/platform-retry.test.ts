import { describe, expect, it, vi } from 'vitest';

const calls: number[] = [];
let statuses: number[] = [];
vi.mock('@forge/api', () => ({
  asUser: () => ({
    requestJira: async () => {
      const status = statuses.shift() ?? 200;
      calls.push(status);
      return { ok: status < 400, status, headers: new Headers({ 'Retry-After': '0' }), text: async () => '{}' };
    },
  }),
}));
const { callProduct, retryDelayMs, shouldRetry } = await import('../src/platform/product-api');
const path = '/x' as unknown as Parameters<typeof callProduct>[1];

describe('retries', () => {
  it('retries 429 for any method and 5xx only for non-POST', () => {
    expect(shouldRetry('POST', 429)).toBe(true);
    expect(shouldRetry('POST', 503)).toBe(false);
    expect(shouldRetry('PUT', 503)).toBe(true);
    expect(shouldRetry('GET', 500)).toBe(false);
    expect(shouldRetry('GET', 404)).toBe(false);
  });

  it('honours Retry-After with a cap, otherwise backs off', () => {
    expect(retryDelayMs(1, '2')).toBe(2000);
    expect(retryDelayMs(1, '60')).toBe(5000);
    expect([1, 2, 3].map((a) => retryDelayMs(a, null))).toEqual([500, 1000, 2000]);
  });

  it('retries until success, at most 3 times', async () => {
    calls.length = 0;
    statuses = [429, 503, 200];
    expect((await callProduct('jira', path)).ok).toBe(true);
    expect(calls).toEqual([429, 503, 200]);
    calls.length = 0;
    statuses = [429, 429, 429, 429, 200];
    const r = await callProduct('jira', path, { method: 'POST' });
    expect(r.status).toBe(429);
    expect(calls).toHaveLength(4);
  });
});

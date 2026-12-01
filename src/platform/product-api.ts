/**
 * Thin wrapper over Forge product fetch. Always runs as the current user
 * (asUser), so SpecSmith can never do more than the person clicking.
 * Never throws for HTTP errors: returns { ok:false, status, errorText }.
 */
import { asUser, type Route } from '@forge/api';

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  errorText: string | null;
}

export interface CallInit {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  json?: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
}

export const MAX_RETRIES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 429 = request was not processed, safe to repeat for any method.
 * 5xx = it may have been processed, so only repeat idempotent methods:
 * repeating a POST could create a duplicate page or issue.
 */
export function shouldRetry(method: string, status: number): boolean {
  if (status === 429) return true;
  return (status === 502 || status === 503 || status === 504) && method !== 'POST';
}

/** Honours Retry-After (seconds) up to 5 s, else 0.5 s, 1 s, 2 s; keeps resolver calls inside their time limit. */
export function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const s = retryAfter === null ? NaN : Number(retryAfter);
  return Number.isFinite(s) && s >= 0 ? Math.min(s * 1000, 5000) : 250 * 2 ** attempt;
}

export async function callProduct<T>(product: 'confluence' | 'jira', path: Route, init: CallInit = {}): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: 'application/json', ...init.headers };
  let body: string | undefined;
  if (init.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.json);
  } else if (init.rawBody !== undefined) {
    body = init.rawBody;
  }
  const method = init.method ?? 'GET';
  const opts = { method, headers, ...(body !== undefined ? { body } : {}) };
  const client = asUser();
  let res = product === 'confluence' ? await client.requestConfluence(path, opts) : await client.requestJira(path, opts);
  for (let attempt = 1; attempt <= MAX_RETRIES && shouldRetry(method, res.status); attempt++) {
    await sleep(retryDelayMs(attempt, res.headers.get('Retry-After')));
    res = product === 'confluence' ? await client.requestConfluence(path, opts) : await client.requestJira(path, opts);
  }
  const text = await res.text();
  let data: T | null = null;
  if (text.length > 0) {
    try {
      data = JSON.parse(text) as T;
    } catch {
      data = null;
    }
  }
  return { ok: res.ok, status: res.status, data: res.ok ? data : null, errorText: res.ok ? null : text.slice(0, 500) };
}

export function describeError(r: ApiResult<unknown>): string {
  return `HTTP ${r.status}: ${r.errorText ?? 'no body'}`;
}

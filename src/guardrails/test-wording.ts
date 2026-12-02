/**
 * Guardrails for the Test Designer (core rule 7): it may only word checks the
 * rules chose, 1:1 by checkId, and must copy the expected value exactly.
 */
import type { Check } from '../rules/checks';
import type { TestWording } from '../domain/test-plan';
import { guardrailsConfig } from './index';

export interface WordingRejection {
  index: number;
  checkId?: string;
  reason: string;
}

const LIMITS = { title: 80, step: 160, expected: 240, minSteps: 2, maxSteps: 4 };
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\u0000-\u001f\u007f]/;

export function validateTestWording(raw: unknown, checks: Check[], now: string): { accepted: TestWording[]; rejected: WordingRejection[] } {
  if (!Array.isArray(raw)) return { accepted: [], rejected: [{ index: -1, reason: 'wording must be a JSON array.' }] };
  if (raw.length > guardrailsConfig.maxSuggestionsPerCall) return { accepted: [], rejected: [{ index: -1, reason: `Too many items (${raw.length}).` }] };
  const byId = new Map(checks.map((c) => [c.id, c]));
  const forbidden = guardrailsConfig.forbiddenPatterns.map((p) => new RegExp(p, 'i'));
  const seen = new Set<string>();
  const accepted: TestWording[] = [];
  const rejected: WordingRejection[] = [];

  raw.forEach((item: unknown, index) => {
    const o = (item ?? {}) as Record<string, unknown>;
    const checkId = typeof o['checkId'] === 'string' ? o['checkId'] : '';
    const reject = (reason: string) => rejected.push({ index, ...(checkId ? { checkId } : {}), reason });
    const check = byId.get(checkId);
    if (!check) return reject(`Unknown checkId "${checkId}". Word only the checks get-test-checks returned.`);
    if (seen.has(checkId)) return reject('Duplicate checkId in this call.');
    seen.add(checkId);

    const title = typeof o['title'] === 'string' ? o['title'].trim() : '';
    const expected = typeof o['expected'] === 'string' ? o['expected'].trim() : '';
    const steps = Array.isArray(o['steps']) ? o['steps'].map((s) => (typeof s === 'string' ? s.trim() : '')) : [];
    if (!title || title.length > LIMITS.title) return reject(`Title must be 1-${LIMITS.title} characters.`);
    if (steps.length < LIMITS.minSteps || steps.length > LIMITS.maxSteps) return reject(`Give ${LIMITS.minSteps}-${LIMITS.maxSteps} steps.`);
    if (steps.some((s) => !s || s.length > LIMITS.step)) return reject(`Each step must be 1-${LIMITS.step} characters.`);
    if (!expected || expected.length > LIMITS.expected) return reject(`Expected result must be 1-${LIMITS.expected} characters.`);
    if (!expected.includes(check.expected)) return reject(`Expected result must quote the check's expected value exactly: "${check.expected}".`);
    for (const text of [title, expected, ...steps]) {
      if (BAD_CHARS.test(text)) return reject('Control characters or line breaks are not allowed.');
      if (forbidden.some((re) => re.test(text))) return reject('Contains instruction-like text, markup or a link.');
    }
    accepted.push({ checkId, title, steps, expected, source: 'ai', status: 'pending', agent: 'test-designer', createdAt: now });
  });
  return { accepted, rejected };
}

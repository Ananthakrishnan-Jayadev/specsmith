/**
 * Guardrails for the Spec Critic (core rule 7): findings only, on files and
 * columns that exist, with a fixed severity list. It can never set a value.
 */
import guardrailsJson from '../../config/guardrails.json';
import type { FileSpec } from '../domain/spec';
import type { CriticFinding } from '../domain/review';
import { guardrailsConfig } from './index';

export interface FindingRejection {
  index: number;
  reason: string;
}

const LIMITS = guardrailsJson.specCritic;
const SEVERITY = new Set(['info', 'warning']);
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\u0000-\u001f\u007f]/;

export const findingId = (file: string, column: string | null, message: string) => `${file}|${column ?? ''}|${message}`;

export function validateFindings(raw: unknown, files: FileSpec[], now: string): { accepted: CriticFinding[]; rejected: FindingRejection[] } {
  if (!Array.isArray(raw)) return { accepted: [], rejected: [{ index: -1, reason: 'findings must be a JSON array.' }] };
  if (raw.length > LIMITS.maxFindings) return { accepted: [], rejected: [{ index: -1, reason: `Too many findings (${raw.length} > ${LIMITS.maxFindings}). Report the most important ones.` }] };
  const forbidden = guardrailsConfig.forbiddenPatterns.map((p) => new RegExp(p, 'i'));
  const seen = new Set<string>();
  const accepted: CriticFinding[] = [];
  const rejected: FindingRejection[] = [];

  raw.forEach((item: unknown, index) => {
    const o = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const reject = (reason: string) => rejected.push({ index, reason });
    const file = typeof o['file'] === 'string' ? o['file'] : '';
    const column = typeof o['column'] === 'string' && o['column'].trim() ? o['column'] : null;
    const spec = files.find((f) => f.fileName === file);
    if (!spec) return reject(`Unknown file "${file}".`);
    if (column !== null && !spec.columns.some((c) => c.sourceName === column)) return reject(`Unknown column "${column}" in ${file}.`);
    const severity = typeof o['severity'] === 'string' ? o['severity'].trim().toLowerCase() : '';
    if (!SEVERITY.has(severity)) return reject('Severity must be info or warning.');
    const message = typeof o['message'] === 'string' ? o['message'].trim() : '';
    if (!message || message.length > LIMITS.maxMessage) return reject(`Message must be 1-${LIMITS.maxMessage} characters.`);
    if (BAD_CHARS.test(message)) return reject('Control characters or line breaks are not allowed.');
    if (forbidden.some((re) => re.test(message))) return reject('Contains instruction-like text, markup or a link.');
    // The agent never receives sample values; if one shows up anyway, refuse it.
    if (spec.columns.some((c) => c.profile.samples.some((x) => x.length >= 4 && !x.startsWith('‹') && message.toLowerCase().includes(x.toLowerCase())))) return reject('Repeats a raw data value.');
    const id = findingId(file, column, message);
    if (seen.has(id)) return reject('Duplicate finding in this call.');
    seen.add(id);
    accepted.push({ id, file, column, severity: severity as CriticFinding['severity'], message, status: 'pending', agent: 'spec-critic', createdAt: now });
  });
  return { accepted, rejected };
}

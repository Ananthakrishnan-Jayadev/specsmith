/**
 * Guardrails: validate agent output in code before it is stored (core rule 7).
 * Prompts ask nicely; this enforces. Every rejected item says why.
 */
import guardrailsJson from '../../config/guardrails.json';
import type { FileSpec } from '../domain/spec';
import { suggestionId, type Suggestion, type SuggestionField } from '../domain/suggestion';
import { canOverwrite } from '../rules/precedence';
import { defaultConfig } from '../config';

export interface AgentRules {
  fields: string[];
  maxValue: number;
  maxEvidence: number;
  evidenceRequired: boolean;
}
export interface GuardrailsConfig {
  maxSuggestionsPerCall: number;
  agents: Record<string, AgentRules>;
  piiValues: string[];
  forbiddenPatterns: string[];
}
export const guardrailsConfig: GuardrailsConfig = guardrailsJson;

export interface Rejection {
  index: number;
  file?: string;
  column?: string;
  reason: string;
}

export interface ValidationResult {
  accepted: Suggestion[];
  rejected: Rejection[];
}

const str = (v: unknown) => (typeof v === 'string' ? v : null);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/;

export function validateSuggestions(agent: string, raw: unknown, files: FileSpec[], now: string, cfg: GuardrailsConfig = guardrailsConfig): ValidationResult {
  const rules = cfg.agents[agent];
  if (!rules) return { accepted: [], rejected: [{ index: -1, reason: `Unknown agent "${agent}".` }] };
  if (!Array.isArray(raw)) return { accepted: [], rejected: [{ index: -1, reason: 'suggestions must be a JSON array.' }] };
  if (raw.length > cfg.maxSuggestionsPerCall) return { accepted: [], rejected: [{ index: -1, reason: `Too many suggestions (${raw.length} > ${cfg.maxSuggestionsPerCall}).` }] };
  const forbidden = cfg.forbiddenPatterns.map((p) => new RegExp(p, 'i'));

  const accepted: Suggestion[] = [];
  const rejected: Rejection[] = [];
  raw.forEach((item: unknown, index) => {
    const o = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const file = str(o['file']) ?? '';
    const column = str(o['column']) ?? '';
    const reject = (reason: string) => rejected.push({ index, ...(file ? { file } : {}), ...(column ? { column } : {}), reason });

    const field = str(o['field']);
    if (!field || !rules.fields.includes(field)) return reject(`Field "${field ?? ''}" is not allowed for ${agent} (allowed: ${rules.fields.join(', ')}).`);
    const spec = files.find((f) => f.fileName === file);
    const col = spec?.columns.find((c) => c.sourceName === column);
    if (!spec || !col) return reject(`Unknown file/column "${file}"/"${column}".`);

    const value = (str(o['value']) ?? '').trim();
    const evidence = (str(o['evidence']) ?? '').trim();
    if (!value) return reject('Empty value.');
    if (field === 'pii' && !cfg.piiValues.includes(value)) return reject(`Classification must be one of ${cfg.piiValues.join(', ')}.`);
    if (value.length > rules.maxValue) return reject(`Value is ${value.length} characters (max ${rules.maxValue}).`);
    if (rules.evidenceRequired && !evidence) return reject('Evidence is required.');
    if (evidence.length > rules.maxEvidence) return reject(`Evidence is ${evidence.length} characters (max ${rules.maxEvidence}).`);
    for (const text of [value, evidence]) {
      if (CONTROL.test(text) || /[\r\n]/.test(text)) return reject('Control characters or line breaks are not allowed.');
      if (forbidden.some((re) => re.test(text))) return reject('Contains instruction-like text, markup or a link.');
    }
    // The agent never receives sample values; if one shows up anyway, refuse it.
    const leak = col.profile.samples.find((s) => s.length >= 4 && !s.startsWith('‹') && (value + ' ' + evidence).toLowerCase().includes(s.toLowerCase()));
    if (leak !== undefined) return reject('Repeats a raw data value.');

    const current = field === 'description' ? col.description : col.pii;
    if (!canOverwrite(current.source, 'ai')) return reject(`Would overwrite a ${current.source} value; agents only fill TBD fields.`);

    let category: string | undefined;
    if (field === 'pii') {
      const c = str(o['category'])?.trim();
      if (c) {
        if (!/^[a-z_]{2,40}$/.test(c)) return reject('Category must be snake_case letters, max 40.');
        // Only categories the masking policy covers, so an accepted verdict always has a treatment (F12).
        if (value !== 'NONE' && !Object.hasOwn(defaultConfig.masking.policies, c)) return reject(`Unknown category "${c}"; use one of: ${Object.keys(defaultConfig.masking.policies).join(', ')}.`);
        category = c;
      }
    }
    if (field === 'description' && value.toUpperCase() === 'UNCLEAR') return reject(`Agent could not describe it: ${evidence || 'no reason given'}`);

    accepted.push({
      id: suggestionId(agent, file, column, field), agent, file, column, field: field as SuggestionField,
      value, ...(category ? { category } : {}), evidence, createdAt: now, status: 'pending',
    });
  });
  return { accepted, rejected };
}

/** Merge new pending suggestions: a new one replaces an older PENDING one with the same id; decided ones are kept. */
export function mergeSuggestions(existing: Suggestion[], incoming: Suggestion[]): Suggestion[] {
  const byId = new Map(existing.map((s) => [s.id, s]));
  for (const s of incoming) {
    const old = byId.get(s.id);
    if (!old || old.status === 'pending') byId.set(s.id, s);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

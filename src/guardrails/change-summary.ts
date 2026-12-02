/**
 * Guardrails for the Change Analyst (core rule 7): the summary may only talk
 * about the structured diff, so every sentence must cite a real item ID.
 */
import type { DriftItem } from '../domain/drift';
import { guardrailsConfig } from './index';

export const MAX_SUMMARY = 1200;
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\u0000-\u0009\u000b-\u001f\u007f]/;

export function validateChangeSummary(raw: unknown, items: DriftItem[]): { ok: true; text: string } | { ok: false; reason: string } {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return { ok: false, reason: 'The summary is empty.' };
  if (text.length > MAX_SUMMARY) return { ok: false, reason: `The summary is ${text.length} characters (max ${MAX_SUMMARY}).` };
  if (BAD_CHARS.test(text)) return { ok: false, reason: 'Control characters are not allowed.' };
  if (guardrailsConfig.forbiddenPatterns.some((p) => new RegExp(p, 'i').test(text))) return { ok: false, reason: 'Contains instruction-like text, markup or a link.' };
  const ids = new Set(items.map((i) => i.id));
  const cited = [...text.matchAll(/\bD\d+\b/g)].map((m) => m[0]);
  const unknown = [...new Set(cited.filter((c) => !ids.has(c)))];
  if (unknown.length) return { ok: false, reason: `Cites items that are not in the diff: ${unknown.join(', ')}.` };
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const uncited = sentences.filter((s) => !/\bD\d+\b/.test(s));
  if (uncited.length) return { ok: false, reason: `Every sentence must cite a diff item ID (e.g. [D1]). Uncited: "${uncited[0]?.slice(0, 80)}".` };
  return { ok: true, text };
}

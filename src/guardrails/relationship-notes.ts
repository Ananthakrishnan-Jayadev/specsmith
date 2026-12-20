/**
 * Guardrails for the Link Scout (core rule 7): it may only comment on
 * relationships the rules found, never invent new candidates.
 */
import guardrailsJson from '../../config/guardrails.json';
import type { Relationship } from '../domain/relationship';
import type { RelationshipNote } from '../domain/review';
import { guardrailsConfig } from './index';

export interface NoteRejection {
  index: number;
  relationshipId?: string;
  reason: string;
}

const LIMITS = guardrailsJson.linkScout;
const CONFIDENCE = new Set(['high', 'medium', 'low']);
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\u0000-\u001f\u007f]/;

export function validateRelationshipNotes(raw: unknown, rels: Relationship[], now: string): { accepted: RelationshipNote[]; rejected: NoteRejection[] } {
  if (!Array.isArray(raw)) return { accepted: [], rejected: [{ index: -1, reason: 'notes must be a JSON array.' }] };
  if (raw.length > LIMITS.maxNotes) return { accepted: [], rejected: [{ index: -1, reason: `Too many notes (${raw.length} > ${LIMITS.maxNotes}).` }] };
  const ids = new Set(rels.map((r) => r.id));
  const forbidden = guardrailsConfig.forbiddenPatterns.map((p) => new RegExp(p, 'i'));
  const seen = new Set<string>();
  const accepted: RelationshipNote[] = [];
  const rejected: NoteRejection[] = [];

  raw.forEach((item: unknown, index) => {
    const o = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const relationshipId = typeof o['relationshipId'] === 'string' ? o['relationshipId'] : '';
    const reject = (reason: string) => rejected.push({ index, ...(relationshipId ? { relationshipId } : {}), reason });
    if (!ids.has(relationshipId)) return reject(`Unknown relationshipId "${relationshipId}". Comment only on candidates get-relationship-candidates returned.`);
    if (seen.has(relationshipId)) return reject('Duplicate relationshipId in this call.');
    seen.add(relationshipId);
    const note = typeof o['note'] === 'string' ? o['note'].trim() : '';
    const confidence = typeof o['confidence'] === 'string' ? o['confidence'].trim().toLowerCase() : '';
    if (!note || note.length > LIMITS.maxNote) return reject(`Note must be 1-${LIMITS.maxNote} characters.`);
    if (!CONFIDENCE.has(confidence)) return reject('Confidence must be one of high, medium, low.');
    if (BAD_CHARS.test(note)) return reject('Control characters or line breaks are not allowed.');
    if (forbidden.some((re) => re.test(note))) return reject('Contains instruction-like text, markup or a link.');
    accepted.push({ relationshipId, note, confidence: confidence as RelationshipNote['confidence'], status: 'pending', agent: 'link-scout', createdAt: now });
  });
  return { accepted, rejected };
}

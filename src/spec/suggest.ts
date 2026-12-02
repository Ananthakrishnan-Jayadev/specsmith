/** Applying an accepted suggestion to the spec, through precedence (ai fills TBD only). */
import type { FileSpec, PiiClass } from '../domain/spec';
import type { Suggestion } from '../domain/suggestion';
import { applyIfAllowed } from '../rules/precedence';

export function applySuggestion(specs: FileSpec[], s: Suggestion): { specs: FileSpec[]; applied: boolean; reason?: string } {
  let applied = false;
  let reason: string | undefined;
  const next = specs.map((spec) => {
    if (spec.fileName !== s.file) return spec;
    return {
      ...spec,
      columns: spec.columns.map((c) => {
        if (c.sourceName !== s.column) return c;
        const evidence = `${s.agent}: ${s.evidence}`;
        if (s.field === 'description') {
          const r = applyIfAllowed(c.description, { value: s.value as string | null, source: 'ai' });
          applied = r.applied;
          if (!r.applied) reason = r.reason;
          return r.applied ? { ...c, description: { ...r.field, evidence } } : c;
        }
        const value = { classification: s.value as PiiClass, ...(s.category ? { category: s.category } : {}) };
        const r = applyIfAllowed(c.pii, { value, source: 'ai' });
        applied = r.applied;
        if (!r.applied) reason = r.reason;
        return r.applied ? { ...c, pii: { ...r.field, evidence } } : c;
      }),
    };
  });
  return { specs: next, applied, ...(reason ? { reason } : {}) };
}

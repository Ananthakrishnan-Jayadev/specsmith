/**
 * F14 spec memory. Pure: indexing approved columns, reusing them in a new spec,
 * and searching. Only human-approved values (user, config, or AI a reviewer
 * accepted) are remembered; reused values come back as source `reused`.
 */
import type { ColumnSpec, FileSpec, LogicalType } from '../domain/spec';
import type { Library, MemoryEntry, MemoryOrigin } from '../domain/memory';
import type { Source } from '../rules/precedence';
import { applyIfAllowed } from '../rules/precedence';

const FAMILY: Record<LogicalType, string> = { integer: 'number', decimal: 'number', date: 'temporal', timestamp: 'temporal', boolean: 'boolean', string: 'text' };
const APPROVED: Source[] = ['user', 'config', 'ai'];
const MAX_USES = 20;

export function signatureOf(c: ColumnSpec): string | null {
  const t = c.type.value?.type;
  return t ? `${c.targetName.value}|${FAMILY[t]}` : null;
}

/** Columns whose description or classification a person approved (what the library remembers). */
export function approvedColumns(files: FileSpec[]): number {
  return files.reduce((n, f) => n + f.columns.filter((c) => signatureOf(c) && isApproved(c)).length, 0);
}

const isApproved = (c: ColumnSpec) =>
  (APPROVED.includes(c.description.source) && !!c.description.value) || (APPROVED.includes(c.pii.source) && !!c.pii.value);

export function indexFeed(lib: Library, feed: { feedId: string; name: string }, files: FileSpec[], now: string): Library {
  const next: Library = { ...lib };
  for (const f of files) {
    for (const c of f.columns) {
      const sig = signatureOf(c);
      const approvedDesc = APPROVED.includes(c.description.source) && c.description.value;
      const approvedPii = APPROVED.includes(c.pii.source) && c.pii.value;
      if (!sig || (!approvedDesc && !approvedPii)) continue;
      const origin: MemoryOrigin = { feedId: feed.feedId, feedName: feed.name, table: f.tableName.value, column: c.targetName.value, approvedAt: now };
      const old: MemoryEntry = next[sig] ?? { signature: sig, name: c.targetName.value, typeFamily: sig.split('|')[1] ?? '', uses: [] };
      const same = (u: MemoryOrigin) => u.feedId === origin.feedId && u.table === origin.table && u.column === origin.column;
      next[sig] = {
        ...old,
        ...(approvedDesc ? { description: { value: approvedDesc, ...origin } } : {}),
        ...(approvedPii ? { pii: { value: approvedPii, ...origin } } : {}),
        uses: [origin, ...old.uses.filter((u) => !same(u))].slice(0, MAX_USES),
      };
    }
  }
  return next;
}

const from = (o: MemoryOrigin) => `approved in feed ${o.feedName} (${o.table}.${o.column}) on ${o.approvedAt.slice(0, 10)}`;

/** Pre-fills matching columns from other feeds as `reused`; precedence keeps anything a person or config set. */
export function applyMemory(spec: FileSpec, lib: Library, currentFeedId: string | null): { spec: FileSpec; reused: number } {
  let reused = 0;
  const columns = spec.columns.map((c) => {
    const e = lib[signatureOf(c) ?? ''];
    if (!e) return c;
    let next = c;
    if (e.description && e.description.feedId !== currentFeedId && c.description.source !== 'reused') {
      const r = applyIfAllowed(c.description, { value: e.description.value as string | null, source: 'reused' });
      if (r.applied) next = { ...next, description: { ...r.field, evidence: from(e.description) } };
    }
    if (e.pii && e.pii.feedId !== currentFeedId && c.pii.source !== 'reused') {
      const r = applyIfAllowed(c.pii, { value: e.pii.value, source: 'reused' });
      if (r.applied) next = { ...next, pii: { ...r.field, evidence: from(e.pii) } };
    }
    if (next !== c) reused++;
    return next;
  });
  return { spec: { ...spec, columns }, reused };
}

/** Case-insensitive search over name, description and classification category ("date of birth" finds date_of_birth). */
export function searchLibrary(lib: Library, q: string, limit = 50): MemoryEntry[] {
  const words = q.toLowerCase().replace(/[_?]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
  if (words.length === 0) return [];
  const text = (e: MemoryEntry) => `${e.name} ${e.description?.value ?? ''} ${e.pii?.value.category ?? ''} ${e.pii?.value.classification ?? ''}`.toLowerCase().replace(/_/g, ' ');
  return Object.values(lib)
    .filter((e) => words.every((w) => text(e).includes(w)))
    .sort((a, b) => b.uses.length - a.uses.length || a.signature.localeCompare(b.signature))
    .slice(0, limit);
}

const STOP = new Set(['which', 'what', 'feeds', 'feed', 'have', 'has', 'hold', 'holds', 'with', 'the', 'contain', 'contains', 'columns', 'column', 'any', 'do', 'does', 'of']);

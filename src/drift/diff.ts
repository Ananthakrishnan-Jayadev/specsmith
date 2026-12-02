/**
 * F13 Change Detector: diffs a stored spec against a freshly profiled extract.
 * Pure and deterministic; rules only. Renames are matched by name similarity
 * plus a matching profile, one-to-one, best score first.
 */
import type { ColumnSpec, FileSpec } from '../domain/spec';
import type { DriftItem, DriftSeverity } from '../domain/drift';
import { formatType } from '../spec/edit';
import { toSnakeCase } from '../rules/naming';

type Item = Omit<DriftItem, 'id'>;

const tokens = (name: string) => new Set(toSnakeCase(name).split('_').filter((t) => t.length > 1));
export function nameSimilarity(a: string, b: string): number {
  const x = tokens(a);
  const y = tokens(b);
  const shared = [...x].filter((t) => y.has(t)).length;
  const union = new Set([...x, ...y]).size;
  return union ? shared / union : 0;
}

const ratio = (n: number, d: number) => (d > 0 ? n / d : 0);
const nonNull = (c: ColumnSpec) => c.profile.rowCount - c.profile.nullCount;

/** Same logical type and a similar shape of data: null share and distinct share within 10 points. */
function profilesMatch(a: ColumnSpec, b: ColumnSpec): boolean {
  if (a.type.value?.type !== b.type.value?.type) return false;
  const nullClose = Math.abs(ratio(a.profile.nullCount, a.profile.rowCount) - ratio(b.profile.nullCount, b.profile.rowCount)) <= 0.1;
  const distinctClose = (a.profile.distinctCapped && b.profile.distinctCapped)
    || Math.abs(ratio(a.profile.distinctCount, nonNull(a)) - ratio(b.profile.distinctCount, nonNull(b))) <= 0.1;
  return nullClose && distinctClose;
}

const topPattern = (c: ColumnSpec) => c.profile.topPatterns[0]?.pattern;

/** Pairs removed (old) and added (new) columns that look like the same column renamed. */
export function matchRenames(removed: ColumnSpec[], added: ColumnSpec[]): [ColumnSpec, ColumnSpec][] {
  const candidates: { from: ColumnSpec; to: ColumnSpec; score: number }[] = [];
  for (const from of removed) {
    for (const to of added) {
      if (!profilesMatch(from, to)) continue;
      const sim = nameSimilarity(from.sourceName, to.sourceName);
      const samePattern = topPattern(from) !== undefined && topPattern(from) === topPattern(to);
      if (sim > 0 || samePattern) candidates.push({ from, to, score: sim + (samePattern ? 0.5 : 0) });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.from.sourceName.localeCompare(b.from.sourceName) || a.to.sourceName.localeCompare(b.to.sourceName));
  const usedFrom = new Set<string>();
  const usedTo = new Set<string>();
  const pairs: [ColumnSpec, ColumnSpec][] = [];
  for (const c of candidates) {
    if (usedFrom.has(c.from.sourceName) || usedTo.has(c.to.sourceName)) continue;
    usedFrom.add(c.from.sourceName);
    usedTo.add(c.to.sourceName);
    pairs.push([c.from, c.to]);
  }
  return pairs;
}

const piiText = (c: ColumnSpec) => (c.pii.value ? `${c.pii.value.classification}${c.pii.value.category ? ` (${c.pii.value.category})` : ''}` : 'TBD');
const sensitive = (c: ColumnSpec) => c.pii.value !== null && c.pii.value.classification !== 'NONE';

/** Changes inside one column that exists in both versions. `old` holds approved values; `fresh` holds what the new data shows. */
function columnChanges(file: string, table: string, old: ColumnSpec, fresh: ColumnSpec): Item[] {
  const out: Item[] = [];
  const at = (kind: Item['kind'], before: string, after: string, severity: DriftSeverity): Item => ({ file, table, column: fresh.sourceName, kind, before, after, severity });
  const ot = old.type.value;
  const ft = fresh.type.value;
  if (ot && ft && ot.type !== ft.type) out.push(at('type', formatType(ot), formatType(ft), 'breaking'));
  const oldMax = old.profile.maxLength;
  const newMax = fresh.profile.maxLength;
  if (oldMax !== null && newMax !== null && newMax !== oldMax && ot?.type === 'string') {
    const breaks = ot.length !== undefined && newMax > ot.length;
    out.push(at('length', `values up to ${oldMax} characters${ot.length !== undefined ? ` (spec ${formatType(ot)})` : ''}`, `values up to ${newMax} characters`, breaks ? 'breaking' : newMax > oldMax ? 'review' : 'info'));
  }
  if (old.profile.nullCount === 0 && fresh.profile.nullCount > 0) {
    out.push(at('nullability', 'no empty values', `${fresh.profile.nullCount} empty values`, old.nullable.value === false ? 'breaking' : 'review'));
  }
  if (fresh.pii.source === 'derived' && fresh.pii.value && piiText(fresh) !== piiText(old)) {
    out.push(at('pii', piiText(old), piiText(fresh), sensitive(fresh) ? 'breaking' : 'review'));
  }
  const op = topPattern(old);
  if (op && fresh.profile.topPatterns.length > 0 && !fresh.profile.topPatterns.slice(0, 3).some((p) => p.pattern === op)) {
    out.push(at('pattern', op, topPattern(fresh) ?? '', 'review'));
  }
  return out;
}

export function diffFileSpec(old: FileSpec, fresh: FileSpec): Item[] {
  const file = fresh.fileName;
  const table = old.tableName.value;
  const oldBy = new Map(old.columns.map((c) => [c.sourceName, c]));
  const freshBy = new Map(fresh.columns.map((c) => [c.sourceName, c]));
  const removed = old.columns.filter((c) => !freshBy.has(c.sourceName));
  const added = fresh.columns.filter((c) => !oldBy.has(c.sourceName));
  const renames = matchRenames(removed, added);
  const renamedFrom = new Set(renames.map(([f]) => f.sourceName));
  const renamedTo = new Set(renames.map(([, t]) => t.sourceName));

  const items: Item[] = [];
  for (const c of [...fresh.columns].sort((a, b) => a.position - b.position)) {
    const before = oldBy.get(c.sourceName);
    if (before) {
      items.push(...columnChanges(file, table, before, c));
      continue;
    }
    const pair = renames.find(([, t]) => t.sourceName === c.sourceName);
    if (pair) {
      items.push({ file, table, column: c.sourceName, kind: 'renamed', before: pair[0].sourceName, after: c.sourceName, severity: 'breaking' });
      items.push(...columnChanges(file, table, pair[0], c));
    } else if (!renamedTo.has(c.sourceName)) {
      const t = c.type.value ? formatType(c.type.value) : 'TBD';
      items.push({ file, table, column: c.sourceName, kind: 'added', before: '', after: `${t}${sensitive(c) ? `, ${piiText(c)}` : ''}`, severity: sensitive(c) ? 'breaking' : 'review' });
    }
  }
  for (const c of removed.filter((r) => !renamedFrom.has(r.sourceName)).sort((a, b) => a.position - b.position)) {
    items.push({ file, table, column: c.sourceName, kind: 'removed', before: c.type.value ? formatType(c.type.value) : 'TBD', after: '', severity: 'breaking' });
  }
  return items;
}

/** Numbers items D1… in a stable order (files by name, then column order). */
export function numberItems(items: Item[]): DriftItem[] {
  return items.map((it, i) => ({ id: `D${i + 1}`, ...it }));
}

/** Renamed pairs as new → old, so mergeFileSpec can carry approved values across. */
export function renameMap(old: FileSpec, fresh: FileSpec): Record<string, string> {
  const freshNames = new Set(fresh.columns.map((c) => c.sourceName));
  const oldNames = new Set(old.columns.map((c) => c.sourceName));
  const pairs = matchRenames(old.columns.filter((c) => !freshNames.has(c.sourceName)), fresh.columns.filter((c) => !oldNames.has(c.sourceName)));
  return Object.fromEntries(pairs.map(([f, t]) => [t.sourceName, f.sourceName]));
}

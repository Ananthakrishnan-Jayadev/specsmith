/** F16: the live status shown by the Confluence macro and the Jira issue panel. Pure. */
import type { FeedMeta, SignoffState } from '../domain/feed';
import type { FileSpec } from '../domain/spec';
import type { DriftReport } from '../domain/drift';
import { specStats } from '../spec/edit';
import { testChecks } from '../rules/checks';
import { coverage } from '../render/test-plan-page';

/** Fields per column counted by specStats' TBD total. */
const FIELDS_PER_COLUMN = 6;

export interface FeedStatus {
  feedId: string;
  feedName: string;
  version: number;
  files: number;
  columns: number;
  tbdPercent: number;
  piiCount: number;
  pciCount: number;
  testChecks: number;
  coveragePercent: number;
  signoff: { approved: number; total: number; overall: SignoffState };
  drift: { fromVersion: number; toVersion: number; breaking: number; review: number; info: number } | null;
}

export type StatusResult = { kind: 'ok'; status: FeedStatus } | { kind: 'none'; message: string };

/** Worst state wins: one file needing changes means the feed needs changes. */
function overallSignoff(states: SignoffState[]): SignoffState {
  if (states.length && states.every((s) => s === 'approved')) return 'approved';
  if (states.includes('changes-requested')) return 'changes-requested';
  if (states.includes('in-review')) return 'in-review';
  return 'draft';
}

export function feedStatus(meta: FeedMeta, files: FileSpec[], drift: DriftReport[]): FeedStatus {
  const stats = files.map(specStats);
  const sum = (k: 'columns' | 'tbd' | 'pii' | 'pci') => stats.reduce((n, s) => n + s[k], 0);
  const columns = sum('columns');
  const checks = testChecks(files, meta.relationships ?? []);
  const states = meta.files.map((f) => meta.signoff?.[f]?.state ?? 'draft');
  const latest = drift.reduce<DriftReport | undefined>((a, r) => (!a || r.toVersion > a.toVersion ? r : a), undefined);
  const count = (sev: string) => latest?.items.filter((i) => i.severity === sev).length ?? 0;
  return {
    feedId: meta.feedId,
    feedName: meta.name,
    version: meta.version ?? 1,
    files: meta.files.length,
    columns,
    tbdPercent: columns ? Math.round((sum('tbd') / (columns * FIELDS_PER_COLUMN)) * 100) : 0,
    piiCount: sum('pii'),
    pciCount: sum('pci'),
    testChecks: checks.length,
    coveragePercent: coverage(files, checks).percent,
    signoff: { approved: states.filter((s) => s === 'approved').length, total: states.length, overall: overallSignoff(states) },
    drift: latest ? { fromVersion: latest.fromVersion, toVersion: latest.toVersion, breaking: count('breaking'), review: count('review'), info: count('info') } : null,
  };
}

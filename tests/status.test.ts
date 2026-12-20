import { describe, expect, it } from 'vitest';
import { feedStatus } from '../src/status/summary';
import { feedIdFromLabels } from '../src/resolvers/status';
import type { FeedMeta } from '../src/domain/feed';
import type { DriftReport } from '../src/domain/drift';
import { DEMO_FILES, demoFeed } from './helpers/demo';

const meta = (over: Partial<FeedMeta> = {}): FeedMeta => ({ feedId: 'f1', name: 'Retail Accounts', createdAt: '', updatedAt: '', files: DEMO_FILES, ...over });
const at = { reviewer: null, updatedBy: null, updatedAt: '' };

describe('feed status (F16)', () => {
  it('summarises a fresh feed: version 1, all draft, no drift', () => {
    const s = feedStatus(meta(), demoFeed(), []);
    expect(s).toMatchObject({ feedName: 'Retail Accounts', version: 1, files: 4, signoff: { approved: 0, total: 4, overall: 'draft' }, drift: null });
    expect(s.columns).toBeGreaterThan(0);
    expect(s.tbdPercent).toBeGreaterThan(0);
    expect(s.tbdPercent).toBeLessThanOrEqual(100);
    expect(s.piiCount).toBeGreaterThan(0);
    expect(s.testChecks).toBeGreaterThan(0);
    expect(s.coveragePercent).toBeGreaterThan(0);
  });

  it('worst sign-off wins, and all approved means approved', () => {
    const one = { 'accounts.csv': { state: 'approved' as const, ...at }, 'cards.csv': { state: 'changes-requested' as const, ...at } };
    expect(feedStatus(meta({ signoff: one }), [], []).signoff).toEqual({ approved: 1, total: 4, overall: 'changes-requested' });
    const all = Object.fromEntries(DEMO_FILES.map((f) => [f, { state: 'approved' as const, ...at }]));
    expect(feedStatus(meta({ signoff: all }), [], []).signoff.overall).toBe('approved');
    expect(feedStatus(meta({ files: [] }), [], []).signoff.overall).toBe('draft');
  });

  it('counts the latest drift report by severity', () => {
    const item = (severity: 'breaking' | 'review' | 'info') => ({ id: 'D', file: 'a', table: 'a', column: 'c', kind: 'added' as const, before: '', after: '', severity });
    const reports: DriftReport[] = [
      { fromVersion: 2, toVersion: 3, createdAt: '', items: [item('breaking'), item('breaking'), item('review'), item('info')] },
      { fromVersion: 1, toVersion: 2, createdAt: '', items: [item('info')] },
    ];
    expect(feedStatus(meta({ version: 3 }), [], reports).drift).toEqual({ fromVersion: 2, toVersion: 3, breaking: 2, review: 1, info: 1 });
  });
});

describe('feed id from issue labels', () => {
  it('reads the specsmith-feed label and ignores others', () => {
    expect(feedIdFromLabels(['specsmith-tpl-x', 'specsmith-feed-abc123'])).toBe('abc123');
    expect(feedIdFromLabels(['other'])).toBeNull();
  });
  it('fails closed on labels for two feeds', () => {
    expect(() => feedIdFromLabels(['specsmith-feed-a', 'specsmith-feed-b'])).toThrow(/2 SpecSmith feeds/);
  });
});

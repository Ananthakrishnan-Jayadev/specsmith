import { describe, expect, it, vi } from 'vitest';
import type { FeedMeta } from '../src/domain/feed';

const store = new Map<string, unknown>();
vi.mock('@forge/kvs', () => ({
  default: {
    get: async (k: string) => store.get(k),
    set: async (k: string, v: unknown) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
  },
  WhereConditions: {},
}));

const { FeedRepo } = await import('../src/storage/feeds');
const { forgeKV } = await import('../src/storage/forge-kv');
const { indexFeed } = await import('../src/memory/library');
const { editField } = await import('../src/spec/edit');
const { demoSpec } = await import('./helpers/demo');
const { resolveFeed, listFeedsResult, searchColumns, getFeedSpec } = await import('../src/actions/library-actions');

const meta = (feedId: string, name: string): FeedMeta => ({ feedId, name, createdAt: 'x', updatedAt: '2026-12-01', files: ['customers.csv'] });

describe('F17 read-only library actions', () => {
  it('resolves a feed by id or exact name and fails closed on duplicates', () => {
    const feeds = [meta('f1', 'Retail Accounts'), meta('f2', 'Drift Demo'), meta('f3', 'drift demo')];
    expect(resolveFeed(feeds, 'f2', '')).toMatchObject({ feedId: 'f2' });
    expect(resolveFeed(feeds, '', 'retail accounts')).toMatchObject({ feedId: 'f1' });
    expect(resolveFeed(feeds, '', 'Drift Demo')).toMatchObject({ error: expect.stringContaining('f2, f3') });
    expect(resolveFeed(feeds, '', 'Retail')).toHaveProperty('error');
    expect(resolveFeed(feeds, 'nope', '')).toHaveProperty('error');
    expect(resolveFeed(feeds, '', '')).toHaveProperty('error');
  });

  it('lists feeds filtered by name', () => {
    const r = listFeedsResult([meta('f1', 'Retail Accounts'), meta('f2', 'Drift Demo')], 'drift');
    expect(r.feeds).toEqual([expect.objectContaining({ feedId: 'f2', version: 1, publishedSpace: null })]);
  });

  it('searches the library with citations and returns feed facts without samples', async () => {
    let s = demoSpec('v1', 'customers.csv');
    s = editField(s, 'dob', 'description', 'Customer date of birth.');
    const repo = new FeedRepo(forgeKV);
    await repo.put(meta('f1', 'Retail Accounts'));
    await repo.putFile('f1', s);
    await repo.putLibrary(indexFeed({}, { feedId: 'f1', name: 'Retail Accounts' }, [s], '2026-12-01T10:00:00Z'));

    const found = await searchColumns({ query: 'which feeds hold date of birth?' });
    expect(found).toMatchObject({ matches: 1, entries: [{ column: 'dob', description: 'Customer date of birth.', foundIn: [{ feedName: 'Retail Accounts', table: 'customers', column: 'dob' }] }] });
    expect(await searchColumns({})).toHaveProperty('error');

    const spec = await getFeedSpec({ feedName: 'retail accounts' });
    expect(spec).toMatchObject({ feedId: 'f1', version: 1, files: ['customers.csv'] });
    const samples = s.columns.flatMap((c) => c.profile.samples).filter((v) => v.length > 3);
    const text = JSON.stringify(spec);
    expect(samples.length).toBeGreaterThan(0);
    for (const v of samples) expect(text).not.toContain(JSON.stringify(v));
  });
});

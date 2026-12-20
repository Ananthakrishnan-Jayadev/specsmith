import { describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@forge/kvs', () => ({
  default: {
    get: async (k: string) => store.get(k),
    set: async (k: string, v: unknown) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
  },
  WhereConditions: {},
}));
vi.mock('@forge/api', () => ({ default: {}, asUser: () => ({}), route: () => '' }));

const { FeedRepo } = await import('../../src/storage/feeds');
const { forgeKV } = await import('../../src/storage/forge-kv');
const { saveTestWording } = await import('../../src/actions/agent-actions');
const { getTestPlan, decideTestWording } = await import('../../src/resolvers/feeds');
const { demoFeed } = await import('../helpers/demo');

describe('Test Designer drafts after wording was already accepted (regression)', () => {
  it('keeps a new draft pending next to the accepted wording; accept replaces, reject keeps the old', async () => {
    const files = demoFeed();
    const repo = new FeedRepo(forgeKV);
    await repo.put({ feedId: 'f1', name: 'Retail', files: files.map((f) => f.fileName), createdAt: '', updatedAt: '' });
    for (const f of files) await repo.putFile('f1', f);
    const [a, b] = (await getTestPlan({ feedId: 'f1' })).checks;
    if (!a || !b) throw new Error('no checks');
    const draft = (title: string) => JSON.stringify([a, b].map((c) => ({ checkId: c.id, title, steps: ['one', 'two'], expected: c.expected })));

    await saveTestWording({ feedId: 'f1', wording: draft('first') });
    await decideTestWording({ feedId: 'f1', ids: [a.id, b.id], status: 'accepted' });
    let plan = await getTestPlan({ feedId: 'f1' });
    expect(plan.pending).toEqual([]);
    expect(plan.wording[a.id]?.title).toBe('first');

    const res = await saveTestWording({ feedId: 'f1', wording: draft('second') });
    expect(res).toMatchObject({ stored: 2 });
    plan = await getTestPlan({ feedId: 'f1' });
    expect(plan.pending.map((w) => w.title)).toEqual(['second', 'second']); // was [] before the fix
    expect(plan.wording[a.id]?.title).toBe('first'); // accepted wording stays live meanwhile

    await decideTestWording({ feedId: 'f1', ids: [a.id], status: 'accepted' });
    await decideTestWording({ feedId: 'f1', ids: [b.id], status: 'rejected' });
    plan = await getTestPlan({ feedId: 'f1' });
    expect(plan.pending).toEqual([]);
    expect(plan.wording[a.id]?.title).toBe('second');
    expect(plan.wording[b.id]?.title).toBe('first');
  });
});

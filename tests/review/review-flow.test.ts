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
const { getRelationshipCandidates, saveRelationshipNotes, getSpecForReview, saveFindings } = await import('../../src/actions/review-actions');
const { getReview, decideLinkNote, decideFindings } = await import('../../src/resolvers/agents');
const { detectRelationships } = await import('../../src/rules/relationships');
const { demoFeed } = await import('../helpers/demo');

describe('Link Scout and Spec Critic: save -> list -> decide', async () => {
  const files = demoFeed();
  const rels = detectRelationships(files);
  const repo = new FeedRepo(forgeKV);
  await repo.put({ feedId: 'f1', name: 'Retail', files: files.map((f) => f.fileName), relationships: rels, createdAt: '', updatedAt: '' });
  for (const f of files) await repo.putFile('f1', f);
  const [a, b] = rels;
  if (!a || !b) throw new Error('demo should have 2+ relationships');

  it('gives the Link Scout candidates and involved-column facts only, never samples', async () => {
    const res = await getRelationshipCandidates({ feedId: 'f1' });
    if ('error' in res) throw new Error(res.error);
    expect(res.candidates.map((c) => c.relationshipId)).toEqual(rels.map((r) => r.id));
    expect(res.columns.length).toBeLessThan(files.flatMap((f) => f.columns).length);
    expect(JSON.stringify(res)).not.toContain('samples');
  });

  it('stores notes pending; accept keeps one accepted note, a new draft does not hide it, reject drops the draft', async () => {
    const res = await saveRelationshipNotes({ feedId: 'f1', notes: JSON.stringify([
      { relationshipId: a.id, note: 'first', confidence: 'high' },
      { relationshipId: 'rel:invented.csv:x->customers.csv:cust_id', note: 'made up', confidence: 'low' },
    ]) });
    expect(res).toMatchObject({ stored: 1, rejected: [{ item: 1 }] });
    expect((await getReview({ feedId: 'f1' })).notes.map((n) => n.status)).toEqual(['pending']);

    await decideLinkNote({ feedId: 'f1', relationshipId: a.id, status: 'accepted' });
    await saveRelationshipNotes({ feedId: 'f1', notes: JSON.stringify([{ relationshipId: a.id, note: 'second', confidence: 'low' }]) });
    let notes = (await getReview({ feedId: 'f1' })).notes;
    expect(notes.map((n) => `${n.note}:${n.status}`).sort()).toEqual(['first:accepted', 'second:pending']);

    await decideLinkNote({ feedId: 'f1', relationshipId: a.id, status: 'rejected' });
    notes = (await getReview({ feedId: 'f1' })).notes;
    expect(notes.map((n) => `${n.note}:${n.status}`)).toEqual(['first:accepted']);
  });

  it('stores findings pending; accept keeps them, a new review replaces only pending ones, dismiss removes', async () => {
    const facts = await getSpecForReview({ feedId: 'f1' });
    if ('error' in facts) throw new Error(facts.error);
    const col = facts.columns[0];
    if (!col) throw new Error('no columns');
    const f = (message: string) => ({ file: col.file, column: col.column, severity: 'info', message });
    await saveFindings({ feedId: 'f1', findings: JSON.stringify([f('keep me'), f('drop me')]) });
    let findings = (await getReview({ feedId: 'f1' })).findings;
    expect(findings.map((x) => x.status)).toEqual(['pending', 'pending']);

    await decideFindings({ feedId: 'f1', ids: [findings[0]?.id ?? ''], status: 'accepted' });
    await saveFindings({ feedId: 'f1', findings: JSON.stringify([f('keep me'), f('new one')]) });
    findings = (await getReview({ feedId: 'f1' })).findings;
    expect(findings.map((x) => `${x.message}:${x.status}`)).toEqual(['keep me:accepted', 'new one:pending']);

    await decideFindings({ feedId: 'f1', ids: findings.map((x) => x.id), status: 'dismissed' });
    expect((await getReview({ feedId: 'f1' })).findings).toEqual([]);
  });
});

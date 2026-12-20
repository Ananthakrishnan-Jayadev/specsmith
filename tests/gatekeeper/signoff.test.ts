import { describe, expect, it } from 'vitest';
import { completeSignoffStory } from '../../src/gatekeeper/signoff';
import { FakeJira } from './fake-jira';

async function withStory() {
  const j = new FakeJira();
  const { key, id } = await j.createIssue({ projectKey: 'SSD', issueTypeId: '2', summary: 'Requirements sign-off', description: { type: 'doc', version: 1, content: [] }, labels: [] });
  j.writes = 0;
  return { j, ref: { key, id, contentHash: 'h' } };
}

describe('completeSignoffStory', () => {
  it('dry run plans the move and writes nothing', async () => {
    const { j, ref } = await withStory();
    const row = await completeSignoffStory(j, ref, { dryRun: true });
    expect(row).toMatchObject({ status: 'dry-run', action: 'update' });
    expect(row.message).toContain('to Done');
    expect(j.writes).toBe(0);
  });

  it('moves the story to Done, then skips when already done', async () => {
    const { j, ref } = await withStory();
    expect((await completeSignoffStory(j, ref, { dryRun: false })).status).toBe('updated');
    expect(j.issues.get(ref.key)?.status).toBe('Done');
    expect((await completeSignoffStory(j, ref, { dryRun: false })).status).toBe('skipped');
    expect(j.writes).toBe(1);
  });

  it('fails closed when Done transitions are ambiguous or missing, or no story exists', async () => {
    const { j, ref } = await withStory();
    j.transitions.push({ id: '41', name: 'Close', toName: 'Closed', toCategory: 'done' });
    expect((await completeSignoffStory(j, ref, { dryRun: false })).message).toMatch(/several Done statuses/);
    j.transitions = j.transitions.filter((t) => t.toCategory !== 'done');
    expect((await completeSignoffStory(j, ref, { dryRun: false })).message).toMatch(/no transition to a Done/);
    expect((await completeSignoffStory(j, undefined, { dryRun: false })).status).toBe('failed');
    expect(j.writes).toBe(0);
  });
});

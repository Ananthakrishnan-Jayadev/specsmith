import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../../src/config';
import { profileRows } from '../../src/profile/profiler';
import { buildFileSpec } from '../../src/spec/build';
import { editField } from '../../src/spec/edit';
import { allApproved, changedSinceApproval, specHash, transition } from '../../src/signoff/workflow';
import type { FeedMeta, FileSignoff } from '../../src/domain/feed';

const spec = () => buildFileSpec(profileRows('accounts.csv', [['acct_id', 'c_email'], ['A1', 'a@x.io'], ['A2', 'b@x.io']]), defaultConfig);
const T = '2026-12-20T00:00:00.000Z';
const meta = (signoff: Record<string, FileSignoff>): FeedMeta => ({ feedId: 'f1', name: 'R', createdAt: T, updatedAt: T, files: ['accounts.csv'], signoff });

describe('sign-off transitions', () => {
  it('walks draft → in review → changes requested → in review → approved → reopen', () => {
    const s = spec();
    const a = transition(undefined, { state: 'in-review', reviewer: ' Dana ' }, s, 'u1', T);
    expect(a).toMatchObject({ state: 'in-review', reviewer: 'Dana', updatedBy: 'u1' });
    const b = transition(a, { state: 'changes-requested', note: 'Describe acct_id' }, s, 'u2', T);
    expect(b).toMatchObject({ state: 'changes-requested', reviewer: 'Dana', note: 'Describe acct_id' });
    const c = transition(transition(b, { state: 'in-review' }, s, 'u1', T), { state: 'approved' }, s, 'u2', T);
    expect(c.approvedHash).toBe(specHash(s));
    expect(transition(c, { state: 'in-review' }, s, 'u1', T).state).toBe('in-review');
  });

  it('fails closed on disallowed moves and bad input', () => {
    const s = spec();
    expect(() => transition(undefined, { state: 'approved' }, s, null, T)).toThrow(/Cannot move accounts.csv from draft to approved/);
    expect(() => transition(undefined, { state: 'in-review' }, s, null, T)).toThrow(/Name a reviewer/);
    const r = transition(undefined, { state: 'in-review', reviewer: 'Dana' }, s, null, T);
    expect(() => transition(r, { state: 'changes-requested' }, s, null, T)).toThrow(/what needs changing/);
    expect(() => transition(r, { state: 'approved', note: 'x'.repeat(501) }, s, null, T)).toThrow(/500/);
  });
});

describe('allApproved', () => {
  it('needs every file approved and unchanged since approval', () => {
    const s = spec();
    const approved = transition(transition(undefined, { state: 'in-review', reviewer: 'Dana' }, s, null, T), { state: 'approved' }, s, null, T);
    expect(allApproved(meta({}), [s])).toBe(false);
    expect(allApproved(meta({ 'accounts.csv': approved }), [s])).toBe(true);
    const col = s.columns[0];
    if (!col) throw new Error('no column');
    const edited = editField(s, col.sourceName, 'description', 'Account id');
    expect(changedSinceApproval(approved, edited)).toBe(true);
    expect(allApproved(meta({ 'accounts.csv': approved }), [edited])).toBe(false);
  });
});

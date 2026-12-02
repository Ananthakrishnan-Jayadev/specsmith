import { describe, expect, it } from 'vitest';
import { diffFileSpec, nameSimilarity, numberItems, renameMap } from '../../src/drift/diff';
import { mergeFileSpec } from '../../src/spec/merge';
import { editField } from '../../src/spec/edit';
import { demoSpec, DEMO_FILES } from '../helpers/demo';

const pick = (items: ReturnType<typeof diffFileSpec>) => items.map((i) => `${i.kind}:${i.column}:${i.severity}`);

describe('Change Detector (F13) on the demo feed v1 → v2', () => {
  it('finds the rename, the new PII column and the dropped column in customers', () => {
    const items = diffFileSpec(demoSpec('v1', 'customers.csv'), demoSpec('v2', 'customers.csv'));
    expect(pick(items)).toEqual(expect.arrayContaining(['renamed:email_address:breaking', 'added:alt_phone_no:breaking', 'removed:FLAG_X:breaking']));
    expect(items.find((i) => i.kind === 'renamed')).toMatchObject({ before: 'c_email', after: 'email_address' });
    expect(items.find((i) => i.kind === 'added')?.after).toContain('PII (phone)');
    expect(items.some((i) => i.column === 'c_email' || i.column === 'email_address' && i.kind === 'added')).toBe(false);
  });

  it('finds the widened branch number in accounts', () => {
    const items = diffFileSpec(demoSpec('v1', 'accounts.csv'), demoSpec('v2', 'accounts.csv'));
    const len = items.find((i) => i.column === 'branch_no');
    expect(len).toMatchObject({ kind: 'length', before: expect.stringContaining('up to 5'), after: 'values up to 7 characters' });
  });

  it('reports nothing for unchanged files', () => {
    for (const f of ['cards.csv', 'transactions.csv']) expect(diffFileSpec(demoSpec('v1', f), demoSpec('v2', f)), f).toEqual([]);
  });

  it('numbers items and is deterministic', () => {
    const all = () => numberItems(DEMO_FILES.flatMap((f) => diffFileSpec(demoSpec('v1', f), demoSpec('v2', f))));
    expect(all()).toEqual(all());
    expect(all().map((i) => i.id)).toEqual(all().map((_, n) => `D${n + 1}`));
  });

  it('carries approved values across a rename (precedence kept)', () => {
    const v1 = editField(demoSpec('v1', 'customers.csv'), 'c_email', 'description', 'Customer contact email.');
    const v2 = demoSpec('v2', 'customers.csv');
    const merged = mergeFileSpec(v1, v2, renameMap(v1, v2));
    const col = merged.columns.find((c) => c.sourceName === 'email_address');
    expect(col?.description).toMatchObject({ value: 'Customer contact email.', source: 'user' });
    expect(merged.columns.some((c) => c.sourceName === 'FLAG_X')).toBe(false);
  });

  it('scores names by shared tokens', () => {
    expect(nameSimilarity('c_email', 'email_address')).toBeGreaterThan(0);
    expect(nameSimilarity('FLAG_X', 'alt_phone_no')).toBe(0);
  });
});

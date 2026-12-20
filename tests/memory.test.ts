import { describe, expect, it } from 'vitest';
import { applyMemory, indexFeed, searchLibrary, signatureOf } from '../src/memory/library';
import { editField } from '../src/spec/edit';
import { demoSpec } from './helpers/demo';

const NOW = '2026-12-01T10:00:00Z';
const approved = () => {
  let s = demoSpec('v1', 'customers.csv');
  s = editField(s, 'dob', 'description', 'Customer date of birth.');
  s = editField(s, 'city', 'pii', { classification: 'PII', category: 'address' });
  return s;
};

describe('spec memory (F14)', () => {
  it('indexes only human-approved values, by name and type family', () => {
    const lib = indexFeed({}, { feedId: 'f1', name: 'Retail Accounts' }, [approved()], NOW);
    const dob = approved().columns.find((c) => c.sourceName === 'dob');
    expect(signatureOf(dob ?? (undefined as never))).toBe('dob|temporal');
    expect(Object.keys(lib).sort()).toEqual(['city|text', 'dob|temporal']); // derived-only columns are not remembered
    expect(lib['dob|temporal']?.description).toMatchObject({ value: 'Customer date of birth.', feedName: 'Retail Accounts' });
  });

  it('pre-fills another feed as reused, never over a person or config', () => {
    const lib = indexFeed({}, { feedId: 'f1', name: 'Retail Accounts' }, [approved()], NOW);
    const fresh = demoSpec('v1', 'customers.csv');
    const r = applyMemory(fresh, lib, 'f2');
    expect(r.reused).toBe(2);
    const dob = r.spec.columns.find((c) => c.sourceName === 'dob');
    expect(dob?.description).toMatchObject({ value: 'Customer date of birth.', source: 'reused' });
    expect(dob?.description.evidence).toContain('approved in feed Retail Accounts (customers.dob) on 2026-12-01');
    expect(applyMemory(editField(fresh, 'dob', 'description', 'Mine'), lib, 'f2').spec.columns.find((c) => c.sourceName === 'dob')?.description.value).toBe('Mine');
    expect(applyMemory(fresh, lib, 'f1').reused).toBe(0); // its own feed
  });

  it('searches by plain words', () => {
    const lib = indexFeed({}, { feedId: 'f1', name: 'Retail Accounts' }, [approved()], NOW);
    expect(searchLibrary(lib, 'which feeds have date of birth?').map((e) => e.signature)).toEqual(['dob|temporal']);
    expect(searchLibrary(lib, 'address').map((e) => e.signature)).toEqual(['city|text']);
    expect(searchLibrary(lib, 'which feeds')).toEqual([]);
  });

  it('re-indexing the same feed replaces its use instead of duplicating', () => {
    const once = indexFeed({}, { feedId: 'f1', name: 'Retail Accounts' }, [approved()], NOW);
    const twice = indexFeed(once, { feedId: 'f1', name: 'Retail Accounts' }, [approved()], NOW);
    expect(twice['city|text']?.uses).toHaveLength(1);
  });
});

describe('approvedColumns', () => {
  it('counts only columns with a person-approved description or classification', async () => {
    const { approvedColumns } = await import('../src/memory/library');
    expect(approvedColumns([demoSpec('v1', 'customers.csv')])).toBe(0);
    expect(approvedColumns([approved()])).toBe(2);
  });
});

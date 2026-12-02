import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../../src/config';
import { allFindings, formatMasking, maskingFindings, maskingFor } from '../../src/rules/masking';
import { editField } from '../../src/spec/edit';
import { renderFilePage } from '../../src/render/spec-page';
import { demoSpec } from '../helpers/demo';

describe('masking plan (F12)', () => {
  it('has a policy for every category the PII rules can produce', () => {
    for (const r of defaultConfig.pii.rules) expect(defaultConfig.masking.policies[r.category], r.category).toBeDefined();
  });

  it('only uses known treatments and zones', () => {
    const { zones, treatments, policies } = defaultConfig.masking;
    for (const [cat, p] of Object.entries(policies)) {
      expect(Object.keys(p).sort(), cat).toEqual([...zones].sort());
      for (const t of Object.values(p)) expect(treatments[t], `${cat}: ${t}`).toBeDefined();
    }
  });

  it('maps classification to treatment, not for NONE', () => {
    expect(maskingFor({ classification: 'PII', category: 'email' })).toEqual({ raw: 'keep', curated: 'hash', analytics: 'drop' });
    expect(maskingFor({ classification: 'NONE' })).toBeNull();
    expect(formatMasking(maskingFor({ classification: 'PII', category: 'email' }))).toBe('curated: hash · analytics: drop');
    expect(formatMasking(maskingFor({ classification: 'PCI', category: 'card_security_code' }))).toBe('raw: drop · curated: drop · analytics: drop');
  });

  it('flags sensitive columns without a policy as errors, and clears when categorised', () => {
    const spec = demoSpec('v1', 'customers.csv');
    expect(maskingFindings(spec)).toEqual([]); // rule-detected columns all have categories
    const bare = editField(spec, 'city', 'pii', { classification: 'PII' });
    const f = maskingFindings(bare);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ ruleId: 'masking-missing', severity: 'error', column: 'city' });
    expect(allFindings(bare).some((x) => x.ruleId === 'masking-missing')).toBe(true);
    expect(maskingFindings(editField(spec, 'city', 'pii', { classification: 'PII', category: 'address' }))).toEqual([]);
  });

  it('shows the treatment on the spec page', () => {
    expect(renderFilePage('Retail', demoSpec('v1', 'customers.csv'))).toContain('curated: tokenize · analytics: drop');
  });
});

/**
 * Test wording: rules give every check a default title, steps and expected
 * result, so the test plan works with AI off. Accepted AI wording replaces it.
 */
import type { Check, CheckType } from '../rules/checks';
import type { TestWording } from '../domain/test-plan';

export const CHECK_LABELS: Record<CheckType, string> = {
  notNull: 'Not null',
  unique: 'Unique',
  maxLength: 'Max length',
  acceptedValues: 'Allowed values',
  fkPresent: 'Foreign key',
  piiMasked: 'Masked',
};

const STEPS: Record<CheckType, (c: Check) => string[]> = {
  notNull: (c) => [`Query the curated ${c.table} table`, `Count rows where ${c.column} is empty`],
  unique: (c) => [`Query the curated ${c.table} table`, `Group by ${c.column} and count rows per value`],
  maxLength: (c) => [`Query the curated ${c.table} table`, `Find the longest value of ${c.column}`],
  acceptedValues: (c) => [`Query the curated ${c.table} table`, `List the distinct non-empty values of ${c.column}`],
  fkPresent: (c) => [`Query the curated ${c.table} table`, `Look up each ${c.column} in ${c.refTable}.${c.refColumn}`],
  piiMasked: (c) => [`Sample values of ${c.column} in each zone`, 'Compare them with the treatment in the masking policy'],
};

export function defaultWording(c: Check): TestWording {
  return {
    checkId: c.id,
    title: `${c.table}.${c.column}: ${CHECK_LABELS[c.type].toLowerCase()}`,
    steps: STEPS[c.type](c),
    expected: `${c.column}: ${c.expected}.`,
    source: 'rules',
    status: 'accepted',
  };
}

/** The wording to publish for each check: accepted AI wording, else the rules default. */
export function effectiveWording(checks: Check[], stored: Record<string, TestWording>): Record<string, TestWording> {
  return Object.fromEntries(checks.map((c) => {
    const w = stored[c.id];
    return [c.id, w && w.status === 'accepted' ? w : defaultWording(c)];
  }));
}

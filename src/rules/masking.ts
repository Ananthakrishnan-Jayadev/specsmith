/**
 * F12 masking plan: config/masking-policy.json maps a PII/PCI category to a
 * treatment per zone. Rules only; the PII Classifier classifies, this decides.
 */
import type { LintConfig, MaskingConfig } from '../config';
import { defaultConfig } from '../config';
import type { ColumnSpec, FileSpec, LintFinding, PiiSpec } from '../domain/spec';
import { finding, sortFindings } from './lint';

export type Masking = Record<string, string>;

const sensitive = (p: PiiSpec | null) => p !== null && p.classification !== 'NONE';

/** Treatment per zone, or null when the column isn't sensitive or no policy covers it. */
export function maskingFor(pii: PiiSpec | null, cfg: MaskingConfig = defaultConfig.masking): Masking | null {
  if (!sensitive(pii) || !pii?.category) return null;
  return cfg.policies[pii.category] ?? null;
}

/** "curated: hash · analytics: drop" (raw "keep" is omitted as the default). */
export function formatMasking(m: Masking | null, cfg: MaskingConfig = defaultConfig.masking): string {
  if (!m) return '';
  return cfg.zones.filter((z) => m[z] && !(z === cfg.zones[0] && m[z] === 'keep')).map((z) => `${z}: ${m[z]}`).join(' · ');
}

export function maskingFindings(spec: FileSpec, cfg: MaskingConfig = defaultConfig.masking, lint: LintConfig = defaultConfig.lint): LintFinding[] {
  return spec.columns.flatMap((c: ColumnSpec) => {
    const p = c.pii.value;
    if (!sensitive(p) || maskingFor(p, cfg)) return [];
    const why = p?.category ? `category "${p.category}" has no policy` : 'no category set';
    return finding(lint, 'masking-missing', c.sourceName, `${p?.classification} column with no masking policy (${why}). Pick a category in the Classification cell, or add a policy to config/masking-policy.json.`);
  });
}

/** Profiling-time findings plus the ones that depend on current values. */
export function allFindings(spec: FileSpec): LintFinding[] {
  return sortFindings([...spec.findings, ...maskingFindings(spec)]);
}

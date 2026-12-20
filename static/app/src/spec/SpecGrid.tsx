import { useMemo, useState } from 'react';
import type { ColumnSpec, FileSpec, PiiSpec } from '../../../../src/domain/spec';
import { editField, formatType, parseType, setPrimaryKey } from '../../../../src/spec/edit';
import { maskSamples } from '../../../../src/rules/pii';
import { allFindings, formatMasking, maskingFor } from '../../../../src/rules/masking';
import { defaultConfig } from '../../../../src/config';
import { EditableCell } from './EditableCell';
import { SourceBadge } from './Badge';

type Filter = 'all' | 'tbd' | 'pii' | 'findings';

const yesNo = [
  { label: 'Yes', text: 'yes' },
  { label: 'No', text: 'no' },
];
const parseYesNo = (t: string) => (t === 'yes' ? true : t === 'no' ? false : null);

// Categories come from the masking policy, so every choice except a bare PII/PCI has a treatment.
const classOf = (cat: string) => defaultConfig.pii.rules.find((r) => r.category === cat)?.classification ?? 'PII';
const piiOptions = [
  ...Object.keys(defaultConfig.masking.policies).map((cat) => ({ label: `${classOf(cat)} · ${cat.replace(/_/g, ' ')}`, text: `${classOf(cat)}:${cat}` })),
  { label: 'PII (no category)', text: 'PII' },
  { label: 'PCI (no category)', text: 'PCI' },
  { label: 'None', text: 'NONE' },
];
const piiText = (v: PiiSpec | null) => (v ? (v.category ? `${v.classification}:${v.category}` : v.classification) : '');

function parsePii(text: string): PiiSpec | null {
  const [cls, category] = text.split(':');
  if (cls !== 'PII' && cls !== 'PCI' && cls !== 'NONE') return null;
  return category ? { classification: cls, category } : { classification: cls };
}

function PiiLabel({ pii }: { pii: PiiSpec | null }) {
  if (!pii) return <em>TBD</em>;
  const cls = pii.classification === 'PCI' ? 'loz loz-pci' : pii.classification === 'PII' ? 'loz loz-pii' : 'loz';
  return <span className={cls}>{pii.classification}{pii.category ? ` · ${pii.category.replace(/_/g, ' ')}` : ''}</span>;
}

function ProfileSummary({ c }: { c: ColumnSpec }) {
  const p = c.profile;
  const nullPct = p.rowCount ? Math.round((p.nullCount / p.rowCount) * 100) : 0;
  const samples = maskSamples(p.samples, c.pii.value).slice(0, 3);
  const top = p.topPatterns[0]?.pattern;
  return (
    <td className="profile">
      <span>{nullPct}% empty · {p.distinctCapped ? '≥' : ''}{p.distinctCount.toLocaleString()} distinct</span>
      {top && <span className="mono">{top}</span>}
      {samples.length > 0 && <span className="samples">{samples.join(', ')}</span>}
    </td>
  );
}

export function SpecGrid({ spec, onChange }: { spec: FileSpec; onChange: (s: FileSpec) => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const findings = useMemo(() => allFindings(spec), [spec]);
  const withFindings = useMemo(() => new Set(findings.map((f) => f.column).filter(Boolean)), [findings]);

  const visible = spec.columns.filter((c) => {
    if (filter === 'tbd') return [c.targetName, c.type, c.nullable, c.pii, c.description].some((f) => f.source === 'tbd');
    if (filter === 'pii') return c.pii.value?.classification === 'PII' || c.pii.value?.classification === 'PCI';
    if (filter === 'findings') return withFindings.has(c.sourceName);
    return true;
  });

  const edit = (c: ColumnSpec) => ({
    targetName: (v: string) => onChange(editField(spec, c.sourceName, 'targetName', v)),
    type: (v: ReturnType<typeof parseType>) => onChange(editField(spec, c.sourceName, 'type', v)),
    nullable: (v: boolean | null) => onChange(editField(spec, c.sourceName, 'nullable', v)),
    pii: (v: PiiSpec | null) => onChange(editField(spec, c.sourceName, 'pii', v)),
    description: (v: string | null) => onChange(editField(spec, c.sourceName, 'description', v)),
  });

  return (
    <div>
      <div className="toolbar" role="group" aria-label="Filter columns">
        {(['all', 'tbd', 'pii', 'findings'] as const).map((f) => (
          <button key={f} type="button" className={`chip ${filter === f ? 'chip-on' : ''}`} onClick={() => setFilter(f)}>
            {f === 'all' ? `All (${spec.columns.length})` : f === 'tbd' ? 'Needs input' : f === 'pii' ? 'PII / PCI' : 'Has findings'}
          </button>
        ))}
        <span className="muted legend">Click a cell to edit. Hover a badge for its evidence. Yellow = not yet decided.</span>
      </div>
      <div className="grid-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th>#</th><th>Source column</th><th>Target name</th><th>Type</th><th>Nullable</th><th>Key</th><th>Classification</th><th>Description</th><th>Masking</th><th>Profile</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((c) => {
              const e = edit(c);
              return (
                <tr key={c.sourceName}>
                  <td className="num">{c.position + 1}</td>
                  <td className="mono">{c.sourceName}{withFindings.has(c.sourceName) && <span className="dot" title="Has lint findings" />}</td>
                  <EditableCell field={c.targetName} display={(v) => <span className="mono">{v}</span>} toText={(v) => v}
                    parse={(t) => (/^[a-z][a-z0-9_]*$/.test(t.trim()) ? t.trim() : null)} placeholder="snake_case" onSave={e.targetName} />
                  <EditableCell field={c.type} display={(v) => <span className="mono">{formatType(v)}</span>} toText={(v) => formatType(v)}
                    parse={parseType} placeholder="e.g. string(20), decimal(10,2)" onSave={e.type} />
                  <EditableCell field={c.nullable} display={(v) => (v === null ? 'TBD' : v ? 'Yes' : 'No')} toText={(v) => (v === null ? '' : v ? 'yes' : 'no')}
                    parse={parseYesNo} options={yesNo} onSave={e.nullable} />
                  <td className="cell key-cell">
                    <label className="key-toggle" title={c.primaryKey.evidence}>
                      <input type="radio" name={`pk-${spec.fileName}`} checked={c.primaryKey.value} onChange={() => onChange(setPrimaryKey(spec, c.sourceName))} />
                      {c.primaryKey.value && <SourceBadge source={c.primaryKey.source} evidence={c.primaryKey.evidence} />}
                    </label>
                  </td>
                  <EditableCell field={c.pii} display={(v) => <PiiLabel pii={v} />} toText={piiText}
                    parse={parsePii}
                    options={piiOptions} onSave={e.pii} />
                  <EditableCell field={c.description} display={(v) => v} toText={(v) => v ?? ''}
                    parse={(t) => (t.trim().length > 0 && t.trim().length <= 500 ? t.trim() : null)} placeholder="Business description" onSave={e.description} />
                  <td className="muted">{formatMasking(maskingFor(c.pii.value))}</td>
                  <ProfileSummary c={c} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {findings.length > 0 && (
        <details className="findings" open={findings.some((f) => f.severity === 'error')}>
          <summary>Findings ({findings.length})</summary>
          <ul>
            {findings.map((f, i) => (
              <li key={i}>
                <span className={`sev sev-${f.severity}`}>{f.severity}</span>
                {f.column && <span className="mono"> {f.column}</span>}: {f.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

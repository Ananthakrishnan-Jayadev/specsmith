import { useEffect, useState } from 'react';
import { api, type StatusResult } from './api';

type State = { kind: 'loading' } | { kind: 'error'; message: string } | StatusResult;

const SIGNOFF_LABEL = { draft: 'Draft', 'in-review': 'In review', 'changes-requested': 'Changes requested', approved: 'Approved' } as const;

/** F16: compact live status for the Confluence macro and the Jira issue panel. */
export function StatusView() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  useEffect(() => {
    api('getStatus').then(setState, (err: unknown) => setState({ kind: 'error', message: err instanceof Error ? err.message : String(err) }));
  }, []);

  if (state.kind === 'loading') return <p className="status-card muted" aria-live="polite">Loading SpecSmith status…</p>;
  if (state.kind === 'error') return <p className="status-card status-error" role="alert">SpecSmith status failed: {state.message}</p>;
  if (state.kind === 'none') return <p className="status-card muted">{state.message}</p>;

  const s = state.status;
  const d = s.drift;
  return (
    <section className="status-card" aria-label="SpecSmith status">
      <header className="status-head">
        <strong>{s.feedName}</strong>
        <span className="status-pill">v{s.version}</span>
        <span className={`status-pill status-signoff-${s.signoff.overall}`}>{SIGNOFF_LABEL[s.signoff.overall]}</span>
      </header>
      <dl className="status-grid">
        <dt>Sign-off</dt>
        <dd>{s.signoff.approved} of {s.signoff.total} files approved</dd>
        <dt>Columns</dt>
        <dd>{s.columns} in {s.files} files · {s.tbdPercent}% TBD</dd>
        <dt>Sensitive</dt>
        <dd>{s.piiCount} PII · {s.pciCount} PCI</dd>
        <dt>Tests</dt>
        <dd>{s.testChecks} checks · {s.coveragePercent}% of columns covered</dd>
        <dt>Drift</dt>
        <dd>{d ? `v${d.fromVersion} → v${d.toVersion}: ${d.breaking} breaking, ${d.review} to review, ${d.info} info` : 'No drift'}</dd>
      </dl>
    </section>
  );
}

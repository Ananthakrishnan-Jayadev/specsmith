/** F9: Spec Critic findings. Advisory only: accepting keeps a review note, it never changes a spec value. */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { rovo } from '@forge/bridge';
import type { FileSpec } from '../../../src/domain/spec';
import { api, type CriticFinding, type FeedMeta } from './api';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ReviewPanel(props: { feed: FeedMeta | null; specs: FileSpec[]; save: () => Promise<FeedMeta> }) {
  const { feed, specs, save } = props;
  const [findings, setFindings] = useState<CriticFinding[]>([]);
  const [rovoOn, setRovoOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const feedId = feed?.feedId;

  useEffect(() => {
    rovo.isEnabled().then(setRovoOn).catch(() => setRovoOn(false));
  }, []);
  const refresh = useCallback(() => {
    if (feedId) api('getReview', { feedId }).then((r) => setFindings(r.findings)).catch((e: unknown) => setError(errText(e)));
  }, [feedId]);
  useEffect(refresh, [refresh]);

  const ask = async () => {
    setError(null);
    try {
      const saved = await save(); // the critic reads the saved spec
      await rovo.open({ type: 'forge', agentKey: 'specsmith-spec-critic', agentName: 'SpecSmith Spec Critic', prompt: `Review the spec of SpecSmith feed ${saved.feedId}` });
    } catch (e) {
      setError(errText(e));
    }
  };
  const decide = async (ids: string[], status: 'accepted' | 'dismissed') => {
    if (!feedId || ids.length === 0) return;
    try {
      setFindings(await api('decideFindings', { feedId, ids, status }));
    } catch (e) {
      setError(errText(e));
    }
  };

  if (!feed && !rovoOn) return null;
  const table = (file: string) => specs.find((s) => s.fileName === file)?.tableName.value ?? file;
  const pending = findings.filter((f) => f.status === 'pending');
  const accepted = findings.filter((f) => f.status === 'accepted');
  const rows = (list: CriticFinding[], actions: (f: CriticFinding) => ReactNode) => (
    <table className="rows">
      <thead><tr><th>Where</th><th>Severity</th><th>Finding</th><th /></tr></thead>
      <tbody>
        {list.map((f) => (
          <tr key={f.id}>
            <td className="mono">{table(f.file)}{f.column ? `.${f.column}` : ''}</td>
            <td><span className={`loz ${f.severity === 'warning' ? 'loz-pii' : ''}`}>{f.severity}</span></td>
            <td>{f.message}</td>
            <td className="actions">{actions(f)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <section className="publish">
      <h2>Spec review {pending.length > 0 && <span className="count">{pending.length} findings to review</span>}</h2>
      <p className="muted">The Spec Critic points out soft problems (descriptions that contradict the type or name, inconsistent wording across files). Findings never change the spec; accepted ones are published as review notes on the file page.</p>
      <div className="row">
        {rovoOn && <button type="button" className="button" onClick={() => void ask()}>Ask the Spec Critic</button>}
        {feedId && <button type="button" className="button button-secondary" onClick={refresh}>Check for new findings</button>}
        {pending.length > 1 && <button type="button" className="button button-secondary" onClick={() => void decide(pending.map((f) => f.id), 'dismissed')}>Dismiss all</button>}
      </div>
      {error && <p className="status-error">{error}</p>}
      {pending.length > 0 && rows(pending, (f) => (
        <>
          <button type="button" className="chip" onClick={() => void decide([f.id], 'accepted')}>Accept</button>
          <button type="button" className="chip" onClick={() => void decide([f.id], 'dismissed')}>Dismiss</button>
        </>
      ))}
      {accepted.length > 0 && (
        <>
          <h3>Accepted review notes</h3>
          {rows(accepted, (f) => <button type="button" className="chip" onClick={() => void decide([f.id], 'dismissed')}>Remove</button>)}
        </>
      )}
      {feedId && findings.length === 0 && <p className="muted">No findings yet.</p>}
    </section>
  );
}

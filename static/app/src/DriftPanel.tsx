/**
 * F13: changes found when a new extract is uploaded into a saved feed, the
 * recorded version history, and review of the Change Analyst's summary.
 */
import { useCallback, useEffect, useState } from 'react';
import { rovo } from '@forge/bridge';
import { api, type DriftItem, type DriftReport, type FeedMeta } from './api';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
type Pending = Omit<DriftItem, 'id'>;

function ItemsTable({ items }: { items: (Pending & { id?: string })[] }) {
  return (
    <table className="rows">
      <thead><tr><th>ID</th><th>Column</th><th>Change</th><th>Before</th><th>After</th><th>Severity</th></tr></thead>
      <tbody>
        {items.map((i, n) => (
          <tr key={i.id ?? n}>
            <td className="mono">{i.id ?? `D${n + 1}`}</td>
            <td className="mono">{i.table}{i.column ? `.${i.column}` : ''}</td>
            <td>{i.kind}</td>
            <td className="detail">{i.before}</td>
            <td className="detail">{i.after}</td>
            <td className={i.severity === 'breaking' ? 'status-error' : i.severity === 'review' ? 'warn-text' : 'muted'}>{i.severity}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function DriftPanel(props: { feed: FeedMeta | null; pending: Pending[]; refreshKey: number; save: () => Promise<FeedMeta> }) {
  const { feed, pending, refreshKey, save } = props;
  const [reports, setReports] = useState<DriftReport[]>([]);
  const [rovoOn, setRovoOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const feedId = feed?.feedId;

  useEffect(() => {
    rovo.isEnabled().then(setRovoOn).catch(() => setRovoOn(false));
  }, []);
  const refresh = useCallback(() => {
    if (feedId) api('getDrift', { feedId }).then(setReports).catch((e: unknown) => setError(errText(e)));
  }, [feedId]);
  useEffect(refresh, [refresh, refreshKey]);

  if (!feed || (pending.length === 0 && reports.length === 0)) return null;
  const latest = reports.at(-1);
  const version = feed.version ?? 1;

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="publish">
      <h2>Changes between versions <span className="count">spec v{version}</span></h2>
      {pending.length > 0 && (
        <>
          <p className="warn-text">
            The new extract differs from saved version {version}: {pending.length} change(s), {pending.filter((i) => i.severity === 'breaking').length} breaking.
            Approved values were carried over. Saving records this as version {version + 1}.
          </p>
          <ItemsTable items={pending} />
          <div className="row">
            <button type="button" className="button" disabled={busy} onClick={() => void run(save)}>Save as version {version + 1}</button>
          </div>
        </>
      )}
      {latest && pending.length === 0 && (
        <>
          <p className="muted">
            Version {latest.fromVersion} → {latest.toVersion}: {latest.items.length} change(s). Publishing adds a change report page; the Jira step adds one change story per affected table.
          </p>
          <ItemsTable items={latest.items} />
          <div className="row">
            {rovoOn && (
              <button type="button" className="button" disabled={busy}
                onClick={() => void run(() => rovo.open({ type: 'forge', agentKey: 'specsmith-change-analyst', agentName: 'SpecSmith Change Analyst', prompt: `Summarise the latest changes to SpecSmith feed ${feed.feedId}` }))}>
                Ask the Change Analyst
              </button>
            )}
            <button type="button" className="button button-secondary" onClick={refresh}>Check for a summary</button>
          </div>
          {latest.summary && (
            <div className="report">
              <p><strong>Impact summary</strong> <span className="muted">({latest.summary.status}, drafted by the Change Analyst)</span></p>
              <p>{latest.summary.text}</p>
              {latest.summary.status === 'pending' && (
                <div className="row">
                  <button type="button" className="chip" onClick={() => void run(async () => setReports(await api('decideChangeSummary', { feedId: feed.feedId, toVersion: latest.toVersion, status: 'accepted' })))}>Accept</button>
                  <button type="button" className="chip" onClick={() => void run(async () => setReports(await api('decideChangeSummary', { feedId: feed.feedId, toVersion: latest.toVersion, status: 'rejected' })))}>Reject</button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {error && <p className="status-error">{error}</p>}
    </section>
  );
}

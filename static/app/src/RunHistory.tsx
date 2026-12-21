import { useEffect, useState } from 'react';
import { api, type RunRecord } from './api';
import { RunTable, runKindLabel, runSummary } from './RunTable';

export function RunHistory({ feedId, version }: { feedId: string | null; version: number }) {
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (feedId) api('listRuns', { feedId }).then((r) => { setRuns(r); setError(null); }).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [feedId, version]);
  if (error) return <p className="status-error">Run history could not be loaded: {error}</p>;
  if (runs.length === 0) return null;
  return (
    <details className="runs">
      <summary>Run history ({runs.length})</summary>
      <ul>
        {runs.map((r) => (
          <li key={r.runId}>
            <details>
              <summary>{new Date(r.startedAt).toLocaleString()} · {runKindLabel(r)} · {r.dryRun ? 'preview' : 'applied'} · {runSummary(r)}</summary>
              <RunTable run={r} />
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}

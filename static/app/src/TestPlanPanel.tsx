/**
 * F10: rule-decided checks, their wording, and review of Test Designer drafts.
 * The test plan page and Jira test issues are written by the Publish and Jira steps.
 */
import { useCallback, useEffect, useState } from 'react';
import { rovo } from '@forge/bridge';
import { SourceBadge } from './spec/Badge';
import { api, type Check, type FeedMeta, type TestWording } from './api';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function TestPlanPanel(props: { feed: FeedMeta | null; revision: number; save: () => Promise<FeedMeta> }) {
  const { feed, revision, save } = props;
  const [plan, setPlan] = useState<{ checks: Check[]; wording: Record<string, TestWording>; pending: TestWording[] } | null>(null);
  const [rovoOn, setRovoOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const feedId = feed?.feedId;

  useEffect(() => {
    rovo.isEnabled().then(setRovoOn).catch(() => setRovoOn(false));
  }, []);
  const refresh = useCallback(() => {
    if (feedId) api('getTestPlan', { feedId }).then(setPlan).catch((e: unknown) => setError(errText(e)));
  }, [feedId]);
  useEffect(refresh, [refresh, revision]);

  const ask = async () => {
    setError(null);
    try {
      const saved = await save(); // checks come from the saved spec
      refresh();
      await rovo.open({ type: 'forge', agentKey: 'specsmith-test-designer', agentName: 'SpecSmith Test Designer', prompt: `Word the test checks of SpecSmith feed ${saved.feedId}` });
    } catch (e) {
      setError(errText(e));
    }
  };

  const decide = async (ids: string[], status: 'accepted' | 'rejected') => {
    if (!feedId || ids.length === 0) return;
    try {
      await api('decideTestWording', { feedId, ids, status });
      refresh();
    } catch (e) {
      setError(errText(e));
    }
  };

  if (!feed) return null;
  const checks = plan?.checks ?? [];
  const pending = plan?.pending ?? [];
  const aiCount = Object.values(plan?.wording ?? {}).filter((w) => w.source === 'ai').length;

  return (
    <section className="publish">
      <h2>Test plan {pending.length > 0 && <span className="count">{pending.length} wording drafts to review</span>}</h2>
      <p className="muted">
        {checks.length} checks decided by rules ({aiCount} with accepted AI wording). Saved changes refresh this list. The test plan page is published with the spec, and one Jira test issue per table is created with the stories.
      </p>
      <div className="row">
        {rovoOn && <button type="button" className="button" onClick={() => void ask()}>Ask the Test Designer</button>}
        <button type="button" className="button button-secondary" onClick={refresh}>Check for new wording</button>
        <button type="button" className="button button-secondary" onClick={() => setOpen((o) => !o)}>{open ? 'Hide checks' : 'Show checks'}</button>
        {pending.length > 1 && (
          <>
            <button type="button" className="button button-secondary" onClick={() => void decide(pending.map((w) => w.checkId), 'accepted')}>Accept all {pending.length}</button>
            <button type="button" className="button button-secondary" onClick={() => void decide(pending.map((w) => w.checkId), 'rejected')}>Reject all</button>
          </>
        )}
      </div>
      {error && <p className="status-error">{error}</p>}
      {pending.length > 0 && (
        <table className="rows">
          <thead><tr><th>Check</th><th>Drafted wording</th><th>Expected</th><th /></tr></thead>
          <tbody>
            {pending.map((w) => (
              <tr key={w.checkId}>
                <td className="mono">{w.checkId}</td>
                <td><strong>{w.title}</strong><br /><span className="detail">{w.steps.map((s, i) => `${i + 1}. ${s}`).join(' ')}</span></td>
                <td className="detail">{w.expected}</td>
                <td className="actions">
                  <button type="button" className="chip" onClick={() => void decide([w.checkId], 'accepted')}>Accept</button>
                  <button type="button" className="chip" onClick={() => void decide([w.checkId], 'rejected')}>Reject</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && (
        <table className="rows">
          <thead><tr><th>Check</th><th>Title</th><th>Expected</th><th>Wording</th></tr></thead>
          <tbody>
            {checks.map((c) => {
              const w = plan?.wording[c.id];
              return (
                <tr key={c.id}>
                  <td className="mono">{c.id}</td>
                  <td>{w?.title}</td>
                  <td className="detail">{w?.expected}</td>
                  <td>{w?.source === 'ai' ? <SourceBadge source="ai" evidence={w.agent} /> : <span className="muted">rules</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** F15: per-file review and sign-off, then Preview → Approve moving the sign-off story to Done. */
import { useCallback, useEffect, useState } from 'react';
import { api, type FeedMeta, type SignoffState, type SignoffView } from './api';
import { RunTable, runSummary } from './RunTable';
import { useDryRunFlow } from './useDryRunFlow';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const LABEL: Record<SignoffState, string> = { draft: 'Draft', 'in-review': 'In review', 'changes-requested': 'Changes requested', approved: 'Approved' };
const PILL: Record<SignoffState, string> = { draft: 'pill-skipped', 'in-review': 'pill-dry-run', 'changes-requested': 'pill-failed', approved: 'pill-created' };
const ACTION: Record<SignoffState, string> = { draft: 'Back to draft', 'in-review': 'Send for review', 'changes-requested': 'Request changes', approved: 'Approve' };

export function SignoffPanel(props: { feed: FeedMeta | null; revision: number; save: () => Promise<FeedMeta>; onRun: () => void }) {
  const { feed, revision, save, onRun } = props;
  const [view, setView] = useState<SignoffView | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { reviewer: string; note: string }>>({});
  const [changes, setChanges] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const feedId = feed?.feedId;

  const refresh = useCallback(() => {
    if (feedId) api('getSignoff', { feedId }).then(setView).catch((e: unknown) => setError(errText(e)));
  }, [feedId]);
  useEffect(refresh, [refresh, revision]);

  const flow = useDryRunFlow({
    revision: revision + changes, target: view?.storyKey ?? '', save, onRun,
    run: (id, _target, dryRun) => api('completeSignoff', { feedId: id, dryRun }),
  });

  const draftOf = (file: string) => drafts[file] ?? { reviewer: view?.files.find((f) => f.file === file)?.signoff?.reviewer ?? '', note: '' };
  const edit = (file: string, patch: Partial<{ reviewer: string; note: string }>) => setDrafts((d) => ({ ...d, [file]: { ...draftOf(file), ...patch } }));

  const move = async (file: string, state: SignoffState) => {
    setBusy(file);
    setError(null);
    try {
      const saved = await save(); // the approval hash is taken from the saved spec
      const d = draftOf(file);
      setView(await api('setSignoff', { feedId: saved.feedId, file, state, reviewer: d.reviewer, note: d.note }));
      setDrafts(({ [file]: _done, ...rest }) => rest);
      setChanges((n) => n + 1);
      onRun(); // refresh the feed summary
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  };

  if (!feed) return null;
  return (
    <section className="publish">
      <h2>Review and sign-off</h2>
      <p className="muted">Each file needs its reviewer's approval. Publish the spec again to show the sign-off state on the Confluence pages.</p>
      {error && <p className="status-error">{error}</p>}
      {view && (
        <table className="rows">
          <thead><tr><th>File</th><th>State</th><th>Reviewer</th><th>Note</th><th /></tr></thead>
          <tbody>
            {view.files.map((f) => (
              <tr key={f.file}>
                <td className="mono">{f.file}</td>
                <td>
                  <span className={`pill ${PILL[f.state]}`}>{LABEL[f.state]}</span>
                  {f.changed && <p className="warn-text">Changed since approval: review again.</p>}
                  {f.signoff?.note && <p className={f.state === 'changes-requested' ? 'warn-text' : 'detail'}>{f.signoff.note}</p>}
                </td>
                <td className="field"><input aria-label={`Reviewer for ${f.file}`} value={draftOf(f.file).reviewer} maxLength={100} onChange={(e) => edit(f.file, { reviewer: e.target.value })} /></td>
                <td className="field"><input aria-label={`Note for ${f.file}`} value={draftOf(f.file).note} maxLength={500} placeholder={f.state === 'in-review' ? 'What needs changing?' : 'Optional'} onChange={(e) => edit(f.file, { note: e.target.value })} /></td>
                <td>
                  {f.next.map((s) => (
                    <button key={s} type="button" className="button button-secondary" disabled={busy !== null} onClick={() => void move(f.file, s)}>
                      {f.state === 'approved' ? 'Reopen' : ACTION[s]}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {view?.allApproved && (
        <>
          <p className="status-ok">Every file is approved.</p>
          {!view.storyKey && <p className="muted">Plan the stories in Jira to get a "Requirements sign-off" story to close.</p>}
          <div className="row">
            <button type="button" className="button button-secondary" disabled={!view.storyKey || flow.busy !== null} onClick={() => void flow.doPreview()}>
              {flow.busy === 'preview' ? 'Previewing…' : 'Preview: move the sign-off story to Done'}
            </button>
            <button type="button" className="button" disabled={!flow.preview || flow.stale || flow.writes === 0 || flow.busy !== null} onClick={() => void flow.doApply()}>
              {flow.busy === 'apply' ? 'Moving…' : 'Approve & move to Done'}
            </button>
          </div>
        </>
      )}
      {flow.error && <p className="status-error">{flow.error}</p>}
      {flow.preview && (
        <div className="report">
          <p className={flow.stale ? 'warn-text' : 'muted'}>{flow.stale ? 'Sign-off changed after this preview. Preview again.' : `Dry run: ${runSummary(flow.preview.run)}. Nothing has been written yet.`}</p>
          <RunTable run={flow.preview.run} label="Issue" />
        </div>
      )}
      {flow.result && (
        <div className="report">
          <p className={flow.result.counts.failed ? 'warn-text' : 'status-ok'}>Done: {runSummary(flow.result)}.</p>
          <RunTable run={flow.result} label="Issue" />
        </div>
      )}
    </section>
  );
}

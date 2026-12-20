/** Detected foreign keys with accept/reject, plus a live ER diagram preview. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { rovo } from '@forge/bridge';
import { api, type FeedMeta, type RelationshipNote } from './api';
import type { FileSpec } from '../../../src/domain/spec';
import type { Relationship } from '../../../src/domain/relationship';
import { decideRelationship } from '../../../src/rules/relationships';
import { renderErd } from '../../../src/render/erd';
import { SourceBadge } from './spec/Badge';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function RelationshipsPanel(props: { specs: FileSpec[]; relationships: Relationship[]; canDetect: boolean; onChange: (r: Relationship[]) => void; feed: FeedMeta | null; save: () => Promise<FeedMeta> }) {
  const { specs, relationships, canDetect, onChange, feed, save } = props;
  // F8: Link Scout notes are advisory; accepting one never changes a decision.
  const [notes, setNotes] = useState<RelationshipNote[]>([]);
  const [rovoOn, setRovoOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const feedId = feed?.feedId;
  useEffect(() => {
    rovo.isEnabled().then(setRovoOn).catch(() => setRovoOn(false));
  }, []);
  const refresh = useCallback(() => {
    if (feedId) api('getReview', { feedId }).then((r) => setNotes(r.notes)).catch((e: unknown) => setError(errText(e)));
  }, [feedId]);
  useEffect(refresh, [refresh]);
  const ask = async () => {
    setError(null);
    try {
      const saved = await save(); // the agent reads the saved relationships
      await rovo.open({ type: 'forge', agentKey: 'specsmith-link-scout', agentName: 'SpecSmith Link Scout', prompt: `Explain the relationship candidates of SpecSmith feed ${saved.feedId}` });
    } catch (e) {
      setError(errText(e));
    }
  };
  const decide = async (relationshipId: string, status: 'accepted' | 'rejected') => {
    if (!feedId) return;
    try {
      setNotes(await api('decideLinkNote', { feedId, relationshipId, status }));
    } catch (e) {
      setError(errText(e));
    }
  };
  const ids = new Set(relationships.map((r) => r.id));
  const pending = notes.filter((n) => n.status === 'pending' && ids.has(n.relationshipId));
  const acceptedNote = (id: string) => notes.find((n) => n.relationshipId === id && n.status === 'accepted');
  // renderErd escapes every name it writes, so injecting its SVG is safe.
  const svg = useMemo(() => renderErd(specs, relationships), [specs, relationships]);
  const table = (file: string) => specs.find((s) => s.fileName === file)?.tableName.value ?? file;

  return (
    <section className="publish">
      <h2>Relationships {pending.length > 0 && <span className="count">{pending.length} Link Scout notes to review</span>}</h2>
      {relationships.length > 0 && (
        <div className="row">
          {rovoOn && <button type="button" className="button" onClick={() => void ask()}>Ask the Link Scout</button>}
          {feedId && <button type="button" className="button button-secondary" onClick={refresh}>Check for new notes</button>}
        </div>
      )}
      {error && <p className="status-error">{error}</p>}
      {!canDetect && <p className="muted">Relationships are detected from the uploaded files. Re-upload the CSVs to detect again; saved decisions are kept.</p>}
      {relationships.length === 0 ? (
        <p className="muted">No relationships between files were found.</p>
      ) : (
        <table className="rows">
          <thead>
            <tr><th>From</th><th>To</th><th>Evidence</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {relationships.map((r) => (
              <tr key={r.id} className={r.decision.value === 'rejected' ? 'row-muted' : ''}>
                <td className="mono">{table(r.fromFile)}.{r.fromColumn}</td>
                <td className="mono">{table(r.toFile)}.{r.toColumn}</td>
                <td className="detail">
                  <span className={`loz ${r.confidence === 'high' ? 'loz-ok' : ''}`}>{r.confidence}</span> {r.evidence}
                  {acceptedNote(r.id) && <><br /><SourceBadge source="ai" evidence={`Link Scout, ${acceptedNote(r.id)?.confidence} confidence`} /> {acceptedNote(r.id)?.note}</>}
                </td>
                <td>
                  {r.decision.value === 'proposed' ? 'Proposed' : r.decision.value === 'accepted' ? 'Confirmed' : 'Rejected'}{' '}
                  <SourceBadge source={r.decision.source} evidence={r.decision.evidence} />
                </td>
                <td className="actions">
                  <button type="button" className="chip" disabled={r.decision.value === 'accepted'} onClick={() => onChange(decideRelationship(relationships, r.id, 'accepted'))}>Confirm</button>
                  <button type="button" className="chip" disabled={r.decision.value === 'rejected'} onClick={() => onChange(decideRelationship(relationships, r.id, 'rejected'))}>Reject</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pending.length > 0 && (
        <table className="rows">
          <thead><tr><th>Candidate</th><th>Link Scout note</th><th>Confidence</th><th /></tr></thead>
          <tbody>
            {pending.map((n) => (
              <tr key={n.relationshipId}>
                <td className="mono">{n.relationshipId.replace(/^rel:/, '')}</td>
                <td>{n.note}</td>
                <td>{n.confidence}</td>
                <td className="actions">
                  <button type="button" className="chip" onClick={() => void decide(n.relationshipId, 'accepted')}>Accept</button>
                  <button type="button" className="chip" onClick={() => void decide(n.relationshipId, 'rejected')}>Reject</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {specs.length > 0 && (
        <details className="erd" open>
          <summary>ER diagram (dashed = proposed, solid = confirmed)</summary>
          <div className="erd-canvas" dangerouslySetInnerHTML={{ __html: svg }} />
        </details>
      )}
    </section>
  );
}

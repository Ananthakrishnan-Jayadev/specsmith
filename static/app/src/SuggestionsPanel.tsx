/**
 * AI suggestions waiting for review. Accept applies the value as source `ai`
 * (precedence: only over TBD); Edit & accept stores the reviewer's text as `user`.
 */
import { useCallback, useEffect, useState } from 'react';
import { rovo } from '@forge/bridge';
import type { FileSpec } from '../../../src/domain/spec';
import { applySuggestion } from '../../../src/spec/suggest';
import { editField } from '../../../src/spec/edit';
import { api, type FeedMeta, type Suggestion } from './api';

// Keys match the rovo:agent modules in manifest.yml.
const AGENTS = [
  { key: 'specsmith-describer', name: 'SpecSmith Describer', label: 'Describer', prompt: 'Describe the TBD columns of SpecSmith feed' },
  { key: 'specsmith-pii-classifier', name: 'SpecSmith PII Classifier', label: 'PII Classifier', prompt: 'Classify the unclassified columns of SpecSmith feed' },
] as const;

const errText =(e: unknown) => (e instanceof Error ? e.message : String(e));

export function SuggestionsPanel(props: {
  feed: FeedMeta | null;
  specs: FileSpec[];
  setSpecs: (fn: (s: FileSpec[]) => FileSpec[]) => void;
  save: () => Promise<FeedMeta>;
}) {
  const { feed, specs, setSpecs, save } = props;
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [rovoOn, setRovoOn] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const feedId = feed?.feedId;

  useEffect(() => {
    rovo.isEnabled().then(setRovoOn).catch(() => setRovoOn(false));
  }, []);
  const refresh = useCallback(() => {
    if (feedId) api('listSuggestions', { feedId }).then(setSuggestions).catch((e: unknown) => setError(errText(e)));
  }, [feedId]);
  useEffect(refresh, [refresh]);

  const ask = async (agent: (typeof AGENTS)[number]) => {
    setError(null);
    try {
      const saved = await save(); // the agent reads the saved spec
      await rovo.open({ type: 'forge', agentKey: agent.key, agentName: agent.name, prompt: `${agent.prompt} ${saved.feedId}` });
    } catch (e) {
      setError(errText(e));
    }
  };

  const decide = async (ids: string[], status: 'accepted' | 'rejected') => {
    if (!feedId || ids.length === 0) return;
    try {
      setSuggestions(await api('decideSuggestions', { feedId, ids, status }));
    } catch (e) {
      setError(errText(e));
    }
  };

  const accept = (list: Suggestion[]) => {
    const done: string[] = [];
    const skipped: string[] = [];
    let next = specs;
    for (const s of list) {
      const r = applySuggestion(next, s);
      if (r.applied) {
        next = r.specs;
        done.push(s.id);
      } else skipped.push(`${s.column}: ${r.reason ?? 'not applied'}`);
    }
    setSpecs(() => next);
    void decide(done, 'accepted');
    if (skipped.length) setError(`Not applied (a person or rule already set these): ${skipped.join('; ')}`);
  };

  const acceptEdited = (s: Suggestion, text: string) => {
    const value = text.trim();
    if (!value || value.length > 500) return;
    setSpecs((current) => current.map((spec) => (spec.fileName === s.file ? editField(spec, s.column, 'description', value) : spec)));
    setEditing(null);
    void decide([s.id], 'accepted');
  };

  const pending = suggestions.filter((s) => s.status === 'pending');
  const table = (file: string) => specs.find((x) => x.fileName === file)?.tableName.value ?? file;

  return (
    <section className="publish">
      <h2>AI suggestions {pending.length > 0 && <span className="count">{pending.length} to review</span>}</h2>
      {rovoOn === false && <p className="muted">Rovo is not available on this site. SpecSmith works fully without it; TBD fields stay yellow for people to fill in.</p>}
      <div className="row">
        {rovoOn && AGENTS.map((a) => (
          <button key={a.key} type="button" className="button" disabled={specs.length === 0} onClick={() => void ask(a)}>
            Ask the {a.label}
          </button>
        ))}
        <button type="button" className="button button-secondary" disabled={!feedId} onClick={refresh}>Check for new suggestions</button>
        {pending.length > 1 && (
          <>
            <button type="button" className="button button-secondary" onClick={() => accept(pending)}>Accept all {pending.length}</button>
            <button type="button" className="button button-secondary" onClick={() => void decide(pending.map((s) => s.id), 'rejected')}>Reject all</button>
          </>
        )}
      </div>
      {rovoOn && <p className="muted">The agent opens in Rovo Chat. When it says it has saved suggestions, click "Check for new suggestions".</p>}
      {error && <p className="status-error">{error}</p>}
      {pending.length > 0 && (
        <table className="rows">
          <thead>
            <tr><th>Column</th><th>Field</th><th>Suggestion</th><th>Evidence</th><th /></tr>
          </thead>
          <tbody>
            {pending.map((s) => (
              <tr key={s.id}>
                <td className="mono">{table(s.file)}.{s.column}</td>
                <td>{s.field === 'pii' ? 'Classification' : 'Description'}<br /><span className="muted">{s.agent}</span></td>
                <td>
                  {editing?.id === s.id ? (
                    <input className="edit-suggestion" value={editing.text} autoFocus maxLength={500}
                      onChange={(e) => setEditing({ id: s.id, text: e.target.value })}
                      onKeyDown={(e) => { if (e.key === 'Enter') acceptEdited(s, editing.text); if (e.key === 'Escape') setEditing(null); }} />
                  ) : (
                    <>{s.value}{s.category ? ` (${s.category.replace(/_/g, ' ')})` : ''}</>
                  )}
                </td>
                <td className="detail">{s.evidence}</td>
                <td className="actions">
                  {editing?.id === s.id ? (
                    <button type="button" className="chip" onClick={() => acceptEdited(s, editing.text)}>Save</button>
                  ) : (
                    <>
                      <button type="button" className="chip" onClick={() => accept([s])}>Accept</button>
                      {s.field === 'description' && <button type="button" className="chip" onClick={() => setEditing({ id: s.id, text: s.value })}>Edit</button>}
                      <button type="button" className="chip" onClick={() => void decide([s.id], 'rejected')}>Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

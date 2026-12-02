/** F14: search approved column definitions across all feeds ("which feeds have date of birth?"). */
import { useState, type FormEvent } from 'react';
import { api, type MemoryEntry } from './api';

export function LibraryPanel() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<MemoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      setResults(await api('searchLibrary', { q }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className="card">
      <h2>Spec library</h2>
      <p className="muted">Column definitions people approved in published feeds. New uploads pre-fill matching columns from here (shown as "reused").</p>
      <form className="row" onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span className="field-label">Search</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. which feeds have date of birth?" maxLength={200} />
        </label>
        <button type="submit" className="button button-secondary" disabled={!q.trim()}>Search</button>
      </form>
      {error && <p className="status-error">{error}</p>}
      {results && results.length === 0 && <p className="muted">No approved columns match.</p>}
      {results && results.length > 0 && (
        <table className="rows">
          <thead><tr><th>Column</th><th>Description</th><th>Classification</th><th>Approved in</th></tr></thead>
          <tbody>
            {results.map((e) => (
              <tr key={e.signature}>
                <td className="mono">{e.name} <span className="muted">({e.typeFamily})</span></td>
                <td>{e.description?.value ?? <span className="muted">n/a</span>}</td>
                <td>{e.pii ? `${e.pii.value.classification}${e.pii.value.category ? ` · ${e.pii.value.category.replace(/_/g, ' ')}` : ''}` : <span className="muted">n/a</span>}</td>
                <td className="detail">{e.uses.map((u) => `${u.feedName} (${u.table}.${u.column})`).join('; ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

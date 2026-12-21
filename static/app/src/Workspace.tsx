import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import type { FileSpec } from '../../../src/domain/spec';
import { defaultConfig } from '../../../src/config';
import { buildFileSpec } from '../../../src/spec/build';
import { specStats } from '../../../src/spec/edit';
import { mergeFileSpec } from '../../../src/spec/merge';
import { sanitizeForUpload } from '../../../src/spec/sanitize';
import { api, type FeedMeta } from './api';
import { runProfile, type ProfileMode } from './profiling/runProfile';
import { SpecGrid } from './spec/SpecGrid';
import { PublishPanel } from './PublishPanel';
import { StoriesPanel } from './StoriesPanel';
import { RunHistory } from './RunHistory';
import { RelationshipsPanel } from './RelationshipsPanel';
import { SuggestionsPanel } from './SuggestionsPanel';
import { TestPlanPanel } from './TestPlanPanel';
import { ReviewPanel } from './ReviewPanel';
import { DriftPanel } from './DriftPanel';
import { SignoffPanel } from './SignoffPanel';
import { FeedSummary } from './FeedSummary';
import { diffFileSpec, numberItems, renameMap } from '../../../src/drift/diff';
import type { DriftItem } from '../../../src/domain/drift';
import { applyMemory, signatureOf } from '../../../src/memory/library';
import type { Relationship } from '../../../src/domain/relationship';
import { detectRelationships, mergeRelationships } from '../../../src/rules/relationships';

/** Frontend invoke payload limit is 500 KB (Forge docs); keep headroom. */
const MAX_SPEC_CHARS = 450_000;

interface FileState {
  name: string;
  status: 'profiling' | 'done' | 'error';
  rows: number;
  mode?: ProfileMode;
  ms?: number;
  reused?: number;
  error?: string;
}

export function Workspace() {
  const [feedName, setFeedName] = useState('Retail Accounts');
  const [feed, setFeed] = useState<FeedMeta | null>(null);
  const [savedFeeds, setSavedFeeds] = useState<FeedMeta[]>([]);
  const [files, setFiles] = useState<FileState[]>([]);
  const [specs, setSpecsRaw] = useState<FileSpec[]>([]);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [runsVersion, setRunsVersion] = useState(0);
  // F13: drift vs the saved spec, per file; a ref so overlapping saves record it once.
  const [drift, setDriftState] = useState<Record<string, Omit<DriftItem, 'id'>[]>>({});
  const driftRef = useRef(drift);
  const savedSpecs = useRef<FileSpec[]>([]); // the baseline drift is measured against
  const setDrift = (d: Record<string, Omit<DriftItem, 'id'>[]>) => {
    driftRef.current = d;
    setDriftState(d);
  };
  const [relationships, setRelationshipsRaw] = useState<Relationship[]>([]);
  const setRelationships = (r: Relationship[]) => {
    setRelationshipsRaw(r);
    setRevision((v) => v + 1);
  };
  // Hashes exist only for files profiled in this browser session (never stored).
  const canDetect = specs.length > 0 && specs.every((s) => s.columns.some((c) => c.profile.valueHashes.length > 0));
  useEffect(() => {
    if (!canDetect) return;
    setRelationshipsRaw((existing) => mergeRelationships(existing, detectRelationships(specs), specs.map((s) => s.fileName)));
  }, [specs, canDetect]);

  /** Every spec change bumps the revision, which invalidates an earlier preview. */
  const setSpecs = useCallback((fn: (ss: FileSpec[]) => FileSpec[]) => {
    setSpecsRaw(fn);
    setRevision((r) => r + 1);
  }, []);

  useEffect(() => {
    api('listFeeds').then(setSavedFeeds).catch(() => undefined);
  }, [feed?.feedId]);

  const openFeed = async (feedId: string) => {
    setLoadError(null);
    try {
      const { meta, files: loaded } = await api('getFeed', { feedId });
      setFeed(meta);
      setFeedName(meta.name);
      setFiles([]);
      setDrift({});
      savedSpecs.current = loaded;
      setSpecs(() => loaded.sort((a, b) => a.fileName.localeCompare(b.fileName)));
      setRelationshipsRaw(meta.relationships ?? []);
      setActive(loaded[0]?.fileName ?? null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  };

  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteFeed = async () => {
    if (!feed) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    try {
      await api('deleteFeed', { feedId: feed.feedId });
      setFeed(null); // the specs stay on screen as an unsaved feed
      setSavedFeeds(await api('listFeeds'));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  };

  /** After a run, reload feed metadata (published links, locked space/project). */
  const afterRun = () => {
    setRunsVersion((v) => v + 1);
    api('listFeeds')
      .then((all) => {
        setSavedFeeds(all);
        setFeed((f) => (f ? (all.find((x) => x.feedId === f.feedId) ?? f) : f));
      })
      .catch(() => undefined);
  };

  const save = async (): Promise<FeedMeta> => {
    const clean = specs.map(sanitizeForUpload);
    const tooBig = clean.find((s) => JSON.stringify(s).length > MAX_SPEC_CHARS);
    if (tooBig) throw new Error(`${tooBig.fileName} is too large to save in one request (over ${MAX_SPEC_CHARS.toLocaleString()} characters).`);
    const meta = await api('saveFeed', { feedId: feed?.feedId ?? null, name: feedName, fileNames: clean.map((s) => s.fileName), relationships });
    for (const spec of clean) await api('saveFile', { feedId: meta.feedId, spec });
    savedSpecs.current = clean;
    const items = Object.keys(driftRef.current).sort().flatMap((f) => driftRef.current[f] ?? []);
    if (items.length > 0) {
      setDrift({});
      const report = await api('recordDrift', { feedId: meta.feedId, items: numberItems(items) });
      const next = { ...meta, version: report.toVersion };
      setFeed(next);
      setRunsVersion((v) => v + 1);
      return next;
    }
    setFeed(meta);
    return meta;
  };
  const [active, setActive] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const patchFile = (name: string, patch: Partial<FileState>) => setFiles((fs) => fs.map((f) => (f.name === name ? { ...f, ...patch } : f)));

  const addFiles = async (list: FileList | File[]) => {
    const csvs = [...list].filter((f) => /\.(csv|txt)$/i.test(f.name) || f.type === 'text/csv');
    if (csvs.length === 0) return;
    setFiles((fs) => [...fs.filter((f) => !csvs.some((c) => c.name === f.name)), ...csvs.map((c) => ({ name: c.name, status: 'profiling' as const, rows: 0 }))]);
    await Promise.all(
      csvs.map(async (file) => {
        const t0 = performance.now();
        try {
          const { profile, mode } = await runProfile(file, (rows) => patchFile(file.name, { rows }));
          let fresh = buildFileSpec(profile, defaultConfig);
          // A saved feed is the baseline: record what changed in this extract (F13).
          const baseline = feed ? savedSpecs.current.find((s) => s.fileName === file.name) : undefined;
          if (baseline) {
            const items = diffFileSpec(baseline, fresh);
            setDrift({ ...driftRef.current, [file.name]: items });
          } else if (feed && savedSpecs.current.length > 0) {
            setDrift({ ...driftRef.current, [file.name]: [{ file: file.name, table: fresh.tableName.value, column: '', kind: 'file-added', before: '', after: `${fresh.columns.length} columns`, severity: 'review' }] });
          }
          // F14: pre-fill from approved columns of other feeds (best effort; the spec works without it).
          let reusedCount = 0;
          try {
            const sigs = fresh.columns.map(signatureOf).filter((x): x is string => x !== null);
            const hit = applyMemory(fresh, await api('lookupMemory', { signatures: sigs }), feed?.feedId ?? null);
            fresh = hit.spec;
            reusedCount = hit.reused;
          } catch {
            /* library unavailable: keep the rules-only spec */
          }
          // Re-uploading a file keeps reviewer edits (precedence: user > derived), across renames too.
          setSpecs((ss) => {
            const old = ss.find((s) => s.fileName === file.name);
            const spec = old ? mergeFileSpec(old, fresh, renameMap(old, fresh)) : fresh;
            return [...ss.filter((s) => s.fileName !== file.name), spec].sort((a, b) => a.fileName.localeCompare(b.fileName));
          });
          setActive((a) => a ?? file.name);
          patchFile(file.name, { status: 'done', rows: profile.rowCount, mode, ms: Math.round(performance.now() - t0), reused: reusedCount });
        } catch (err) {
          patchFile(file.name, { status: 'error', error: err instanceof Error ? err.message : String(err) });
        }
      }),
    );
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void addFiles(e.dataTransfer.files);
  };

  const current = specs.find((s) => s.fileName === active) ?? specs[0];

  return (
    <section className="card">
      <div className="feed-header">
        <label className="field">
          <span className="field-label">Feed name</span>
          <input value={feedName} onChange={(e) => { setFeedName(e.target.value); setRevision((r) => r + 1); }} />
        </label>
        {savedFeeds.length > 0 && (
          <label className="field">
            <span className="field-label">Open a saved feed</span>
            <select value={feed?.feedId ?? ''} onChange={(e) => e.target.value && void openFeed(e.target.value)}>
              <option value="">{feed ? 'Unsaved changes' : 'Choose…'}</option>
              {savedFeeds.map((f) => (
                <option key={f.feedId} value={f.feedId}>
                  {f.name} · {f.files.length} files · {f.confluence?.parent ? `published to ${f.confluence.spaceKey}` : 'not published'} · id {f.feedId}
                </option>
              ))}
            </select>
          </label>
        )}
        {feed && <span className="muted saved-note">Saved as {feed.feedId}{feed.confluence?.parent ? ` · published to ${feed.confluence.spaceKey}` : ''}</span>}
        {feed && (
          <button type="button" className={`chip ${confirmDelete ? 'chip-danger' : ''}`} onClick={() => void deleteFeed()} onBlur={() => setConfirmDelete(false)}
            title="Deletes SpecSmith's saved copy only. Confluence pages and Jira issues are not touched.">
            {confirmDelete ? 'Click again to delete' : 'Delete saved feed'}
          </button>
        )}
      </div>
      {loadError && <p className="status-error">{loadError}</p>}

      <div
        className={`dropzone ${dragging ? 'dropzone-on' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <p><strong>Drop CSV extracts here</strong> or</p>
        <label className="button">
          Choose files
          <input type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => e.target.files && void addFiles(e.target.files)} />
        </label>
        <p className="muted">Files are profiled in your browser. Raw data is never uploaded.</p>
      </div>

      {files.length > 0 && (
        <ul className="file-status">
          {files.map((f) => (
            <li key={f.name}>
              <span className="mono">{f.name}</span>{' '}
              {f.status === 'profiling' && <span className="muted">profiling… {f.rows.toLocaleString()} rows</span>}
              {f.status === 'done' && <span className="muted">{f.rows.toLocaleString()} rows · {f.ms} ms · {f.mode === 'worker' ? 'background thread' : 'main thread'}{f.reused ? ` · ${f.reused} columns pre-filled from the spec library` : ''}</span>}
              {f.status === 'error' && <span className="status-error">{f.error}</span>}
            </li>
          ))}
        </ul>
      )}

      {specs.length === 0 && files.length === 0 && (
        <p className="muted empty-hint">No files yet. Drop the CSV extracts of one feed above, or open a saved feed.</p>
      )}

      {specs.length > 0 && current && (
        <>
          <FeedSummary feed={feed} specs={specs} />
          <div className="tabs" role="tablist">
            {specs.map((s) => {
              const st = specStats(s);
              return (
                <button key={s.fileName} role="tab" aria-selected={s.fileName === current.fileName}
                  className={`tab ${s.fileName === current.fileName ? 'tab-on' : ''}`} onClick={() => setActive(s.fileName)}>
                  <span className="mono">{s.tableName.value}</span>
                  <span className="tab-stats">
                    {st.columns} cols · <span className={st.tbd ? 'warn-text' : ''}>{st.tbd} TBD</span>
                    {st.pii + st.pci > 0 && ` · ${st.pii + st.pci} sensitive`}
                    {st.errors > 0 && <span className="status-error"> · {st.errors} errors</span>}
                  </span>
                </button>
              );
            })}
          </div>
          <SpecGrid spec={current} onChange={(next) => setSpecs((ss) => ss.map((s) => (s.fileName === next.fileName ? next : s)))} />
          <SuggestionsPanel feed={feed} specs={specs} setSpecs={setSpecs} save={save} />
          <ReviewPanel feed={feed} specs={specs} save={save} />
          <DriftPanel feed={feed} pending={Object.keys(drift).sort().flatMap((f) => drift[f] ?? [])} refreshKey={runsVersion} save={save} />
          <TestPlanPanel feed={feed} revision={runsVersion} save={save} />
          <SignoffPanel feed={feed} revision={revision} save={save} onRun={afterRun} />
          <RelationshipsPanel specs={specs} relationships={relationships} canDetect={canDetect} onChange={setRelationships} feed={feed} save={save} />
          <PublishPanel feed={feed} revision={revision} save={save} onRun={afterRun} />
          <StoriesPanel feed={feed} revision={revision} save={save} onRun={afterRun} />
          <RunHistory feedId={feed?.feedId ?? null} version={runsVersion} />
        </>
      )}
    </section>
  );
}

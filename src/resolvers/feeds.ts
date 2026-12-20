/**
 * Feed endpoints: save/load specs, publish through the Gatekeeper, run log.
 * Thin glue: validation + repo + gatekeeper. Logic lives in pure modules.
 */
import type { FeedMeta, RunRecord, SignoffState, SignoffView } from '../domain/feed';
import { countRows } from '../domain/feed';
import type { FileSpec } from '../domain/spec';
import type { Relationship } from '../domain/relationship';
import type { Suggestion } from '../domain/suggestion';
import { FeedRepo, newFeedId } from '../storage/feeds';
import { forgeKV, listByPrefix } from '../storage/forge-kv';
import { publishSpecPages } from '../gatekeeper/publish';
import { confluencePort } from '../platform/confluence';
import { jiraPort } from '../platform/jira';
import { planStories } from '../gatekeeper/stories';
import { defaultConfig } from '../config';
import { exportPack } from '../exporters';
import { sanitizeForUpload } from '../spec/sanitize';
import { testChecks, type Check } from '../rules/checks';
import { effectiveWording } from '../testplan/wording';
import { testStoryKey, withTestStories } from '../testplan/stories';
import { renderTestPlanPage, testPlanTitle } from '../render/test-plan-page';
import type { TestWording } from '../domain/test-plan';
import type { DriftItem, DriftReport } from '../domain/drift';
import { changePageKey, changePageTitle, renderChangePage } from '../render/change-page';
import { withChangeStories } from '../drift/stories';
import { approvedColumns, indexFeed, searchLibrary as search } from '../memory/library';
import type { RunRow } from '../domain/feed';
import type { MemoryEntry } from '../domain/memory';
import { NEXT_STATES, allApproved, changedSinceApproval, stateOf, transition } from '../signoff/workflow';
import { completeSignoffStory } from '../gatekeeper/signoff';
import type { PageSignoff } from '../render/spec-page';

export const TEST_PLAN_PAGE = '__test-plan__';

/** Rule-decided checks plus the wording to publish (accepted AI, else rules default). */
async function testPlanOf(r: FeedRepo, meta: FeedMeta, files: FileSpec[]) {
  const checks = testChecks(files, meta.relationships ?? []);
  const stored = await r.getWording(meta.feedId);
  return { checks, stored, wording: effectiveWording(checks, stored) };
}

const repo = () => new FeedRepo(forgeKV);

/** F8/F9: accepted agent notes for the published pages, sorted so output stays deterministic. */
async function reviewNotesOf(r: FeedRepo, feedId: string) {
  const notes = (await r.getLinkNotes(feedId)).filter((n) => n.status === 'accepted');
  const reviewNotes: Record<string, string[]> = {};
  for (const f of (await r.getFindings(feedId)).filter((x) => x.status === 'accepted').sort((a, b) => a.id.localeCompare(b.id))) {
    (reviewNotes[f.file] ??= []).push(`[${f.severity}] ${f.column ? `${f.column}: ` : ''}${f.message}`);
  }
  return { relationshipNotes: Object.fromEntries(notes.map((n) => [n.relationshipId, n.note])), reviewNotes };
}
const now = () => new Date().toISOString();

export async function saveFeed(p: { feedId: string | null; name: string; fileNames: string[]; relationships: Relationship[] }): Promise<FeedMeta> {
  const name = p.name.trim();
  if (!name || name.length > 80) throw new Error('Feed name must be 1–80 characters.');
  const r = repo();
  const existing = p.feedId ? await r.get(p.feedId) : undefined;
  if (p.feedId && !existing) throw new Error(`Feed ${p.feedId} not found.`);
  // Fail closed on duplicate names: two feeds with one name would publish to the same page titles.
  // Checked only when creating or renaming, so feeds that already share a name can still be saved.
  const renaming = !existing || existing.name.trim().toLowerCase() !== name.toLowerCase();
  const clash = renaming ? (await r.list()).find((f) => f.feedId !== existing?.feedId && f.name.trim().toLowerCase() === name.toLowerCase()) : undefined;
  if (clash) throw new Error(`A feed named "${clash.name}" already exists (id ${clash.feedId}). Open it from "Open a saved feed", or choose another name.`);
  if (p.relationships.length > 200) throw new Error('Too many relationships.');
  const relationships = p.relationships.filter((r) => p.fileNames.includes(r.fromFile) && p.fileNames.includes(r.toFile));
  const meta: FeedMeta = existing
    ? { ...existing, name, files: p.fileNames, relationships, updatedAt: now() }
    : { feedId: newFeedId(), name, files: p.fileNames, relationships, createdAt: now(), updatedAt: now() };
  for (const gone of (existing?.files ?? []).filter((f) => !p.fileNames.includes(f))) await r.deleteFile(meta.feedId, gone);
  await r.put(meta);
  return meta;
}

export async function saveFile(p: { feedId: string; spec: FileSpec }): Promise<{ ok: true }> {
  const r = repo();
  const meta = await r.get(p.feedId);
  if (!meta) throw new Error(`Feed ${p.feedId} not found.`);
  if (!meta.files.includes(p.spec.fileName)) throw new Error(`${p.spec.fileName} is not part of feed ${meta.name}.`);
  const spec = sanitizeForUpload(p.spec); // defence in depth: the UI sanitizes too
  await r.putFile(p.feedId, spec);
  return { ok: true };
}

export async function deleteFeed(p: { feedId: string }): Promise<{ ok: true }> {
  await repo().delete(p.feedId);
  return { ok: true };
}

export async function listFeeds(): Promise<FeedMeta[]> {
  return repo().list();
}

export async function getFeed(p: { feedId: string }): Promise<{ meta: FeedMeta; files: FileSpec[] }> {
  const r = repo();
  const meta = await r.get(p.feedId);
  if (!meta) throw new Error(`Feed ${p.feedId} not found.`);
  return { meta, files: await r.getFiles(meta) };
}

// shortcut: publishes inside one resolver call (~1 s per page, ~1.3 s per attachment; 2 pages + 6 attachments
// measured at 10.8 s). Feeds over ~12 files risk the resolver time limit; move to the async queue (spike S5) then.
// A timed-out run self-heals on the next publish: pages are re-adopted by owner property, attachments upsert by name.
export async function publishFeed(
  p: { feedId: string; spaceKey: string; dryRun: boolean },
  ctx: { accountId: string | null; siteUrl: string | null },
): Promise<RunRecord> {
  const r = repo();
  const meta = await r.get(p.feedId);
  if (!meta) throw new Error(`Feed ${p.feedId} not found.`);
  const files = await r.getFiles(meta);
  const startedAt = now();
  const plan = await testPlanOf(r, meta, files);
  const issues = Object.fromEntries(
    [...new Set(plan.checks.map((c) => c.table))].flatMap((t) => {
      const ref = meta.jira?.stories[testStoryKey(t)];
      return ref ? [[t, { key: ref.key, ...(ref.url ? { url: ref.url } : {}) }]] : [];
    }),
  );
  const result = await publishSpecPages(
    confluencePort(ctx.siteUrl),
    {
      feedId: meta.feedId, feedName: meta.name, files, spaceKey: p.spaceKey, links: meta.confluence,
      exports: exportPack(meta.feedId, meta.name, files, meta.relationships ?? []),
      relationships: meta.relationships ?? [],
      ...(await reviewNotesOf(r, meta.feedId)),
      extraPages: [
        { key: TEST_PLAN_PAGE, title: testPlanTitle(meta.name), body: renderTestPlanPage(meta.name, files, plan.checks, plan.wording, issues) },
        ...(await r.getDrift(meta.feedId)).map((d) => ({ key: changePageKey(d.toVersion), title: changePageTitle(meta.name, d), body: renderChangePage(d, files, plan.checks) })),
      ],
      version: meta.version ?? 1,
      signoff: pageSignoff(meta, files),
      ...(meta.jira?.epic ? { delivery: { epicKey: meta.jira.epic.key, ...(meta.jira.epic.url ? { epicUrl: meta.jira.epic.url } : {}) } } : {}),
    },
    { dryRun: p.dryRun },
  );
  // Only record links when something was actually published (a fully failed run must not lock the space).
  const published = !p.dryRun && !!result.links && (!!result.links.parent || Object.keys(result.links.pages).length > 0);
  if (published && result.links) {
    const latest = (await r.get(meta.feedId)) ?? meta;
    await r.put({ ...latest, confluence: result.links, updatedAt: now() });
  }
  // F14: a clean publish is the approval point; remember human-approved values for other feeds.
  const clean = result.rows.every((x) => x.status !== 'failed');
  if (published && clean && approvedColumns(files) > 0) await r.putLibrary(indexFeed(await r.getLibrary(), meta, files, now()));
  result.rows.push(libraryRow(approvedColumns(files), p.dryRun, published && clean));
  const run: RunRecord = {
    runId: `${meta.feedId}-${Date.parse(startedAt).toString(36)}`,
    feedId: meta.feedId,
    kind: 'publish-confluence',
    dryRun: p.dryRun,
    actor: ctx.accountId,
    startedAt,
    finishedAt: now(),
    rows: result.rows,
    counts: countRows(result.rows),
  };
  await r.addRun(run);
  return run;
}

/** F15: the sign-off block each file page shows. */
function pageSignoff(meta: FeedMeta, files: FileSpec[]): Record<string, PageSignoff> {
  return Object.fromEntries(files.map((f) => {
    const s = meta.signoff?.[f.fileName];
    return [f.fileName, { state: stateOf(meta, f.fileName), reviewer: s?.reviewer ?? null, ...(s?.note ? { note: s.note } : {}), changed: changedSinceApproval(s, f) }];
  }));
}

const SIGNOFF_STORY = 'requirements-signoff';

function signoffView(meta: FeedMeta, files: FileSpec[]): SignoffView {
  return {
    files: meta.files.map((file) => {
      const s = meta.signoff?.[file];
      const state = stateOf(meta, file);
      return { file, state, signoff: s ?? null, changed: changedSinceApproval(s, files.find((f) => f.fileName === file)), next: NEXT_STATES[state] };
    }),
    allApproved: allApproved(meta, files),
    storyKey: meta.jira?.stories[SIGNOFF_STORY]?.key ?? null,
  };
}

export async function getSignoff(p: { feedId: string }): Promise<SignoffView> {
  const { meta, files } = await getFeed(p);
  return signoffView(meta, files);
}

export async function setSignoff(
  p: { feedId: string; file: string; state: SignoffState; reviewer?: string | null; note?: string },
  ctx: { accountId: string | null },
): Promise<SignoffView> {
  if (p.reviewer !== undefined && p.reviewer !== null && typeof p.reviewer !== 'string') throw new Error('Reviewer must be text.');
  if (p.note !== undefined && typeof p.note !== 'string') throw new Error('Note must be text.');
  const r = repo();
  const meta = await r.get(p.feedId);
  if (!meta) throw new Error(`Feed ${p.feedId} not found.`);
  const files = await r.getFiles(meta);
  const spec = files.find((f) => f.fileName === p.file);
  if (!spec) throw new Error(`${p.file} is not part of feed ${meta.name}. Save the feed first.`);
  const next = transition(meta.signoff?.[p.file], { state: p.state, ...(p.reviewer !== undefined ? { reviewer: p.reviewer } : {}), ...(p.note !== undefined ? { note: p.note } : {}) }, spec, ctx.accountId, now());
  // Re-read so a concurrent publish's links or another file's sign-off are kept.
  const latest = (await r.get(meta.feedId)) ?? meta;
  const saved: FeedMeta = { ...latest, signoff: { ...(latest.signoff ?? {}), [p.file]: next }, updatedAt: now() };
  await r.put(saved);
  return signoffView(saved, files);
}

/** F15: once every file is approved, moves the "Requirements sign-off" story to Done (dry run first). */
export async function completeSignoff(p: { feedId: string; dryRun: boolean }, ctx: { accountId: string | null; siteUrl: string | null }): Promise<RunRecord> {
  const r = repo();
  const meta = await r.get(p.feedId);
  if (!meta) throw new Error(`Feed ${p.feedId} not found.`);
  const files = await r.getFiles(meta);
  const startedAt = now();
  const row: RunRow = allApproved(meta, files)
    ? await completeSignoffStory(jiraPort(ctx.siteUrl), meta.jira?.stories[SIGNOFF_STORY], { dryRun: p.dryRun })
    : { target: 'Story: requirements sign-off', action: 'none', status: 'failed', message: 'Not every file is approved (or a spec changed since approval). Finish the review first.' };
  const run: RunRecord = {
    runId: `${meta.feedId}-g${Date.parse(startedAt).toString(36)}`,
    feedId: meta.feedId,
    kind: 'signoff',
    dryRun: p.dryRun,
    actor: ctx.accountId,
    startedAt,
    finishedAt: now(),
    rows: [row],
    counts: countRows([row]),
  };
  await r.addRun(run);
  return run;
}

/** Tells the reviewer what the spec library did. Never counts as a write, so it can't enable Approve on its own. */
function libraryRow(n: number, dryRun: boolean, indexed: boolean): RunRow {
  const base = { target: 'Spec library', action: 'skip' as const, status: 'skipped' as const };
  if (n === 0) return { ...base, message: 'Nothing to remember yet: only values a person set or accepted from an agent are reused in other feeds.' };
  if (dryRun) return { ...base, message: `Will remember ${n} approved column(s) for reuse in other feeds when this publish succeeds.` };
  if (!indexed) return { ...base, message: `Not updated: ${n} approved column(s) will be remembered once a publish finishes with no failed rows.` };
  return { target: 'Spec library', action: 'update', status: 'updated', message: `Remembered ${n} approved column(s) for reuse in other feeds.` };
}

export async function planFeedStories(
  p: { feedId: string; projectKey: string; dryRun: boolean },
  ctx: { accountId: string | null; siteUrl: string | null },
): Promise<RunRecord> {
  const r = repo();
  const meta = await r.get(p.feedId);
  if (!meta) throw new Error(`Feed ${p.feedId} not found.`);
  const files = await r.getFiles(meta);
  const startedAt = now();
  const plan = await testPlanOf(r, meta, files);
  const result = await planStories(
    jiraPort(ctx.siteUrl),
    {
      feedId: meta.feedId, feedName: meta.name, files, projectKey: p.projectKey, templates: withChangeStories(withTestStories(defaultConfig.stories, defaultConfig.testPlan, plan.checks, plan.wording), await r.getDrift(meta.feedId)),
      links: meta.jira, specUrl: meta.confluence?.parent?.url ?? null,
    },
    { dryRun: p.dryRun },
  );
  // Re-read before writing so a concurrent Confluence publish's links are kept.
  if (!p.dryRun && result.links && (result.links.epic || Object.keys(result.links.stories).length > 0)) {
    const latest = (await r.get(meta.feedId)) ?? meta;
    await r.put({ ...latest, jira: result.links, updatedAt: now() });
  }
  const run: RunRecord = {
    runId: `${meta.feedId}-s${Date.parse(startedAt).toString(36)}`,
    feedId: meta.feedId,
    kind: 'plan-stories',
    dryRun: p.dryRun,
    actor: ctx.accountId,
    startedAt,
    finishedAt: now(),
    rows: result.rows,
    counts: countRows(result.rows),
  };
  await r.addRun(run);
  return run;
}

export async function listSuggestions(p: { feedId: string }): Promise<Suggestion[]> {
  return repo().getSuggestions(p.feedId);
}

/** Marks suggestions accepted/rejected. Applying accepted values to the spec happens in the UI, through precedence. */
export async function decideSuggestions(p: { feedId: string; ids: string[]; status: 'accepted' | 'rejected' }): Promise<Suggestion[]> {
  const r = repo();
  const ids = new Set(p.ids);
  const next = (await r.getSuggestions(p.feedId)).map((s) => (ids.has(s.id) && s.status === 'pending' ? { ...s, status: p.status } : s));
  await r.putSuggestions(p.feedId, next);
  return next;
}

export async function getTestPlan(p: { feedId: string }): Promise<{ checks: Check[]; wording: Record<string, TestWording>; pending: TestWording[] }> {
  const r = repo();
  const meta = await r.get(p.feedId);
  if (!meta) throw new Error(`Feed ${p.feedId} not found.`);
  const plan = await testPlanOf(r, meta, await r.getFiles(meta));
  const ids = new Set(plan.checks.map((c) => c.id));
  // Older builds kept drafts in the main map with status 'pending'; show those too.
  const drafts = { ...Object.fromEntries(Object.entries(plan.stored).filter(([, w]) => w.status === 'pending')), ...(await r.getPendingWording(meta.feedId)) };
  return { checks: plan.checks, wording: plan.wording, pending: Object.values(drafts).filter((w) => ids.has(w.checkId)) };
}

export async function decideTestWording(p: { feedId: string; ids: string[]; status: 'accepted' | 'rejected' }): Promise<{ ok: true }> {
  const r = repo();
  const ids = new Set(p.ids);
  const stored = new Map(Object.entries(await r.getWording(p.feedId)));
  const pending = new Map(Object.entries(await r.getPendingWording(p.feedId)));
  for (const id of ids) {
    const old = stored.get(id);
    const draft = pending.get(id) ?? (old?.status === 'pending' ? old : undefined);
    if (!draft) continue;
    pending.delete(id);
    // Accept replaces the live wording; reject keeps whatever was accepted before (or the rules default).
    if (p.status === 'accepted') stored.set(id, { ...draft, status: 'accepted' });
    else if (old?.status === 'pending') stored.delete(id);
  }
  await r.putPendingWording(p.feedId, Object.fromEntries(pending));
  await r.putWording(p.feedId, Object.fromEntries(stored));
  return { ok: true };
}

const KINDS = new Set(['file-added', 'added', 'removed', 'renamed', 'type', 'length', 'nullability', 'pii', 'pattern']);
const SEVERITIES = new Set(['breaking', 'review', 'info']);

/**
 * Records the drift the UI found between the saved spec and a new extract, and
 * bumps the feed version. Items are re-validated and re-numbered here (trust boundary).
 */
export async function recordDrift(p: { feedId: string; items: DriftItem[] }): Promise<DriftReport> {
  const r = repo();
  const meta = await r.get(p.feedId);
  if (!meta) throw new Error(`Feed ${p.feedId} not found.`);
  if (!Array.isArray(p.items) || p.items.length === 0 || p.items.length > 2000) throw new Error('A drift report needs 1–2000 items.');
  const s = (v: unknown) => (typeof v === 'string' ? v.slice(0, 300) : '');
  const items = p.items.map((i, n): DriftItem => {
    if (!KINDS.has(i.kind) || !SEVERITIES.has(i.severity)) throw new Error(`Drift item ${n + 1} has an unknown kind or severity.`);
    return { id: `D${n + 1}`, file: s(i.file), table: s(i.table), column: s(i.column), kind: i.kind, before: s(i.before), after: s(i.after), severity: i.severity };
  });
  const from = meta.version ?? 1;
  const report: DriftReport = { fromVersion: from, toVersion: from + 1, createdAt: now(), items };
  await r.putDrift(meta.feedId, [...(await r.getDrift(meta.feedId)), report]);
  await r.put({ ...meta, version: from + 1, updatedAt: now() });
  return report;
}

export async function getDrift(p: { feedId: string }): Promise<DriftReport[]> {
  return repo().getDrift(p.feedId);
}

export async function decideChangeSummary(p: { feedId: string; toVersion: number; status: 'accepted' | 'rejected' }): Promise<DriftReport[]> {
  const r = repo();
  const reports = (await r.getDrift(p.feedId)).map((d) =>
    d.toVersion === p.toVersion && d.summary?.status === 'pending' ? { ...d, summary: { ...d.summary, status: p.status } } : d,
  );
  await r.putDrift(p.feedId, reports);
  return reports;
}

export async function lookupMemory(p: { signatures: string[] }): Promise<Record<string, MemoryEntry>> {
  const lib = await repo().getLibrary();
  return Object.fromEntries(p.signatures.slice(0, 2000).flatMap((sig) => (lib[sig] ? [[sig, lib[sig]]] : [])));
}

export async function searchLibrary(p: { q: string }): Promise<MemoryEntry[]> {
  return search(await repo().getLibrary(), p.q.slice(0, 200));
}

export async function listRuns(p: { feedId: string }): Promise<RunRecord[]> {
  return listByPrefix<RunRecord>(`run:${p.feedId}:`, 20);
}

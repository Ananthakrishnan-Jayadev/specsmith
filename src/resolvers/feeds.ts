/**
 * Feed endpoints: save/load specs, publish through the Gatekeeper, run log.
 * Thin glue: validation + repo + gatekeeper. Logic lives in pure modules.
 */
import type { FeedMeta, RunRecord } from '../domain/feed';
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

export const TEST_PLAN_PAGE = '__test-plan__';

/** Rule-decided checks plus the wording to publish (accepted AI, else rules default). */
async function testPlanOf(r: FeedRepo, meta: FeedMeta, files: FileSpec[]) {
  const checks = testChecks(files, meta.relationships ?? []);
  const stored = await r.getWording(meta.feedId);
  return { checks, stored, wording: effectiveWording(checks, stored) };
}

const repo = () => new FeedRepo(forgeKV);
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
      extraPages: [{ key: TEST_PLAN_PAGE, title: testPlanTitle(meta.name), body: renderTestPlanPage(meta.name, files, plan.checks, plan.wording, issues) }],
      ...(meta.jira?.epic ? { delivery: { epicKey: meta.jira.epic.key, ...(meta.jira.epic.url ? { epicUrl: meta.jira.epic.url } : {}) } } : {}),
    },
    { dryRun: p.dryRun },
  );
  // Only record links when something was actually published (a fully failed run must not lock the space).
  if (!p.dryRun && result.links && (result.links.parent || Object.keys(result.links.pages).length > 0)) {
    const latest = (await r.get(meta.feedId)) ?? meta;
    await r.put({ ...latest, confluence: result.links, updatedAt: now() });
  }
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
      feedId: meta.feedId, feedName: meta.name, files, projectKey: p.projectKey, templates: withTestStories(defaultConfig.stories, defaultConfig.testPlan, plan.checks, plan.wording),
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
  return { checks: plan.checks, wording: plan.wording, pending: Object.values(plan.stored).filter((w) => w.status === 'pending' && ids.has(w.checkId)) };
}

export async function decideTestWording(p: { feedId: string; ids: string[]; status: 'accepted' | 'rejected' }): Promise<{ ok: true }> {
  const r = repo();
  const stored = await r.getWording(p.feedId);
  for (const id of p.ids) {
    const w = stored[id];
    if (w && w.status === 'pending') stored[id] = { ...w, status: p.status };
  }
  await r.putWording(p.feedId, stored);
  return { ok: true };
}

export async function listRuns(p: { feedId: string }): Promise<RunRecord[]> {
  return listByPrefix<RunRecord>(`run:${p.feedId}:`, 20);
}

/** F16 status for the Confluence macro and the Jira issue panel. Reads only. */
import { route } from '@forge/api';
import { FeedRepo } from '../storage/feeds';
import { forgeKV } from '../storage/forge-kv';
import { confluencePort } from '../platform/confluence';
import { callProduct, describeError } from '../platform/product-api';
import { feedLabel } from '../gatekeeper/stories';
import { feedStatus, type StatusResult } from '../status/summary';

const PREFIX = feedLabel('');

/** Feed id from an issue's labels; fails closed when the issue carries labels of two feeds. */
export function feedIdFromLabels(labels: string[]): string | null {
  const ids = [...new Set(labels.filter((l) => l.startsWith(PREFIX)).map((l) => l.slice(PREFIX.length)))].filter(Boolean);
  if (ids.length > 1) throw new Error(`This issue is labelled for ${ids.length} SpecSmith feeds (${ids.join(', ')}); keep one label.`);
  return ids[0] ?? null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});

async function feedIdOfIssue(issueId: string): Promise<string | null> {
  const r = await callProduct<{ fields?: { labels?: string[] } }>('jira', route`/rest/api/3/issue/${issueId}?fields=labels`);
  if (!r.ok) throw new Error(describeError(r));
  return feedIdFromLabels(r.data?.fields?.labels ?? []);
}

/** Finds the feed from the resolver context: macro → page's owner property, issue panel → issue label. */
export async function getStatus(context: Record<string, unknown>): Promise<StatusResult> {
  const ext = obj(context['extension']);
  const pageId = str(obj(ext['content'])['id']);
  const issueId = str(obj(ext['issue'])['id']);
  let feedId: string | null = null;
  if (pageId) feedId = (await confluencePort(null).getOwner(pageId))?.feedId ?? null;
  else if (issueId) feedId = await feedIdOfIssue(issueId);
  const where = issueId ? 'issue' : 'page';
  if (!feedId) return { kind: 'none', message: `This ${where} was not created by SpecSmith, so there is no feed status to show.` };
  const repo = new FeedRepo(forgeKV);
  const meta = await repo.get(feedId);
  if (!meta) return { kind: 'none', message: `This ${where} belongs to SpecSmith feed ${feedId}, which no longer exists in the app.` };
  const [files, drift] = await Promise.all([repo.getFiles(meta), repo.getDrift(feedId)]);
  return { kind: 'ok', status: feedStatus(meta, files, drift) };
}

import type { Relationship } from './relationship';

/** Feeds, published-page links and the run log. */

export interface PageLink {
  pageId: string;
  title: string;
  /** Confluence version number right after SpecSmith's last write. */
  version: number;
  /** sha256 of the storage-format body SpecSmith last wrote. */
  bodyHash: string;
  url?: string;
}

export interface ConfluenceLinks {
  spaceKey: string;
  spaceId: string;
  parent?: PageLink;
  /** Keyed by file name. */
  pages: Record<string, PageLink>;
  /** Export attachments on the parent page, keyed by file name. */
  attachments?: Record<string, { id: string; sha256: string }>;
}

export interface IssueRef {
  key: string;
  id: string;
  /** sha256 of the summary + description text SpecSmith last wrote. */
  contentHash: string;
  url?: string;
  /** Confluence URL the issue's remote link points to, once set. */
  specUrl?: string;
}

export interface JiraLinks {
  projectKey: string;
  projectId: string;
  epic?: IssueRef;
  /** Keyed by story template key. */
  stories: Record<string, IssueRef>;
}

export interface FeedMeta {
  feedId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** File names in this feed (each stored separately). */
  files: string[];
  confluence?: ConfluenceLinks;
  jira?: JiraLinks;
  /** Cross-file foreign keys (detected in the browser, decided by reviewers). */
  relationships?: Relationship[];
  /** Spec version; bumped when a new extract with schema drift is saved (F13). Missing = 1. */
  version?: number;
  /** F15 review and sign-off, keyed by file name. Missing = draft. */
  signoff?: Record<string, FileSignoff>;
}

export type SignoffState = 'draft' | 'in-review' | 'changes-requested' | 'approved';

export interface FileSignoff {
  state: SignoffState;
  /** Who should review (free text, e.g. the data owner's name). */
  reviewer: string | null;
  /** accountId of whoever last changed the state. */
  updatedBy: string | null;
  updatedAt: string;
  /** Reviewer's note, e.g. what needs changing. */
  note?: string;
  /** sha256 of the file spec when it was approved; a different current hash means "changed since approval". */
  approvedHash?: string;
}

export type RowStatus = 'created' | 'updated' | 'skipped' | 'failed' | 'dry-run';
export type RowAction = 'create' | 'update' | 'skip' | 'none';

export interface RunRow {
  /** Human label, e.g. the page title. */
  target: string;
  action: RowAction;
  status: RowStatus;
  message: string;
  id?: string;
  url?: string;
}

export interface RunRecord {
  runId: string;
  feedId: string;
  kind: 'publish-confluence' | 'plan-stories' | 'agent-suggestions';
  dryRun: boolean;
  actor: string | null;
  startedAt: string;
  finishedAt: string;
  rows: RunRow[];
  counts: Record<RowStatus, number>;
}

export function countRows(rows: RunRow[]): Record<RowStatus, number> {
  const counts: Record<RowStatus, number> = { created: 0, updated: 0, skipped: 0, failed: 0, 'dry-run': 0 };
  for (const r of rows) counts[r.status]++;
  return counts;
}

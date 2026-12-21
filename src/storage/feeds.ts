/**
 * Feed repository: metadata, per-file specs (chunked) and the run log.
 * Keys:
 *   feeds:index                 string[] of feedIds
 *   feed:<id>                   FeedMeta
 *   feed:<id>:file:<fileKey>    FileSpec (chunked)
 *   run:<id>:<reverseTime>      RunRecord (newest sorts first)
 */
import type { FileSpec } from '../domain/spec';
import type { FeedMeta, RunRecord } from '../domain/feed';
import type { Suggestion } from '../domain/suggestion';
import type { TestWording } from '../domain/test-plan';
import type { DriftReport } from '../domain/drift';
import type { Library } from '../domain/memory';
import type { CriticFinding, RelationshipNote } from '../domain/review';
import type { KV } from './kv';
import { deleteJson, getJson, putJson } from './chunked';

const INDEX = 'feeds:index';
const feedKey = (id: string) => `feed:${id}`;
/** KVS keys allow [a-zA-Z0-9:._\s-#]; file names may contain anything else. */
export const fileKey = (fileName: string) => fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
const specKey = (id: string, fileName: string) => `feed:${id}:file:${fileKey(fileName)}`;

export function newFeedId(now = Date.now()): string {
  return `f${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export class FeedRepo {
  constructor(private readonly kv: KV) {}

  async list(): Promise<FeedMeta[]> {
    const ids = (await this.kv.get<string[]>(INDEX)) ?? [];
    const metas = await Promise.all(ids.map((id) => this.kv.get<FeedMeta>(feedKey(id))));
    return metas.filter((m): m is FeedMeta => m !== undefined).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get(id: string): Promise<FeedMeta | undefined> {
    return this.kv.get<FeedMeta>(feedKey(id));
  }

  async put(meta: FeedMeta): Promise<void> {
    await this.kv.set(feedKey(meta.feedId), meta);
    const ids = (await this.kv.get<string[]>(INDEX)) ?? [];
    if (!ids.includes(meta.feedId)) await this.kv.set(INDEX, [...ids, meta.feedId]);
  }

  async putFile(feedId: string, spec: FileSpec): Promise<void> {
    await putJson(this.kv, specKey(feedId, spec.fileName), spec);
  }

  getFile(feedId: string, fileName: string): Promise<FileSpec | undefined> {
    return getJson<FileSpec>(this.kv, specKey(feedId, fileName));
  }

  /** Removes SpecSmith's saved data for a feed. Never touches Confluence or Jira. */
  async delete(feedId: string): Promise<void> {
    const meta = await this.get(feedId);
    if (!meta) return;
    for (const f of meta.files) await this.deleteFile(feedId, f);
    await deleteJson(this.kv, `feed:${feedId}:suggestions`);
    await deleteJson(this.kv, `feed:${feedId}:wording`);
    await deleteJson(this.kv, `feed:${feedId}:wording-pending`);
    await deleteJson(this.kv, `feed:${feedId}:drift`);
    await deleteJson(this.kv, `feed:${feedId}:link-notes`);
    await deleteJson(this.kv, `feed:${feedId}:findings`);
    const ids = (await this.kv.get<string[]>(INDEX)) ?? [];
    await this.kv.set(INDEX, ids.filter((id) => id !== feedId));
    await this.kv.delete(feedKey(feedId));
    // shortcut: run log entries (run:<id>:*) are left behind; they hold account IDs (see PRIVACY.md). Clean up if storage use matters.
  }

  async getSuggestions(feedId: string): Promise<Suggestion[]> {
    return (await getJson<Suggestion[]>(this.kv, `feed:${feedId}:suggestions`)) ?? [];
  }

  putSuggestions(feedId: string, list: Suggestion[]): Promise<void> {
    return putJson(this.kv, `feed:${feedId}:suggestions`, list);
  }

  async getWording(feedId: string): Promise<Record<string, TestWording>> {
    return (await getJson<Record<string, TestWording>>(this.kv, `feed:${feedId}:wording`)) ?? {};
  }

  putWording(feedId: string, w: Record<string, TestWording>): Promise<void> {
    return putJson(this.kv, `feed:${feedId}:wording`, w);
  }

  /** Drafts waiting for review, kept apart so a new draft never hides or replaces accepted wording. */
  async getPendingWording(feedId: string): Promise<Record<string, TestWording>> {
    return (await getJson<Record<string, TestWording>>(this.kv, `feed:${feedId}:wording-pending`)) ?? {};
  }

  putPendingWording(feedId: string, w: Record<string, TestWording>): Promise<void> {
    return putJson(this.kv, `feed:${feedId}:wording-pending`, w);
  }

  async getDrift(feedId: string): Promise<DriftReport[]> {
    return (await getJson<DriftReport[]>(this.kv, `feed:${feedId}:drift`)) ?? [];
  }

  putDrift(feedId: string, reports: DriftReport[]): Promise<void> {
    return putJson(this.kv, `feed:${feedId}:drift`, reports);
  }

  /** F8: Link Scout notes; at most one pending and one accepted per relationship. */
  async getLinkNotes(feedId: string): Promise<RelationshipNote[]> {
    return (await getJson<RelationshipNote[]>(this.kv, `feed:${feedId}:link-notes`)) ?? [];
  }

  putLinkNotes(feedId: string, notes: RelationshipNote[]): Promise<void> {
    return putJson(this.kv, `feed:${feedId}:link-notes`, notes);
  }

  /** F9: Spec Critic findings, pending or accepted (dismissed ones are dropped). */
  async getFindings(feedId: string): Promise<CriticFinding[]> {
    return (await getJson<CriticFinding[]>(this.kv, `feed:${feedId}:findings`)) ?? [];
  }

  putFindings(feedId: string, findings: CriticFinding[]): Promise<void> {
    return putJson(this.kv, `feed:${feedId}:findings`, findings);
  }

  // shortcut: the whole spec library is one chunked document (one read + one write per publish).
  // Fine to a few thousand approved columns; move to per-signature keys or Forge SQL beyond that.
  async getLibrary(): Promise<Library> {
    return (await getJson<Library>(this.kv, 'memory:library')) ?? {};
  }

  putLibrary(lib: Library): Promise<void> {
    return putJson(this.kv, 'memory:library', lib);
  }

  deleteFile(feedId: string, fileName: string): Promise<void> {
    return deleteJson(this.kv, specKey(feedId, fileName));
  }

  async getFiles(meta: FeedMeta): Promise<FileSpec[]> {
    const specs = await Promise.all(meta.files.map((f) => this.getFile(meta.feedId, f)));
    return specs.filter((s): s is FileSpec => s !== undefined);
  }

  async addRun(run: RunRecord): Promise<string> {
    const reverse = String(9_999_999_999_999 - Date.parse(run.startedAt)).padStart(13, '0');
    const key = `run:${run.feedId}:${reverse}`;
    await this.kv.set(key, run);
    return key;
  }
}

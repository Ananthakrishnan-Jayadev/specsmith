/**
 * The contract between the Custom UI (static/app) and the backend resolver.
 * Types only, with no runtime imports, so the UI can `import type` it safely.
 *
 * Backend: makeResolver<SpecSmithApi>(...)   (src/resolvers/index.ts)
 * Frontend: makeInvoke<SpecSmithApi>()        (static/app/src/api.ts)
 * A mismatch between the two sides is a compile error.
 */

import type { FeedMeta, RunRecord } from '../domain/feed';
import type { FileSpec } from '../domain/spec';
import type { Relationship } from '../domain/relationship';

export type { Relationship } from '../domain/relationship';
import type { Suggestion } from '../domain/suggestion';
export type { Suggestion } from '../domain/suggestion';
import type { TestWording } from '../domain/test-plan';
export type { TestWording } from '../domain/test-plan';
import type { Check } from '../rules/checks';
import type { DriftItem, DriftReport } from '../domain/drift';
import type { MemoryEntry } from '../domain/memory';
import type { StatusResult } from '../status/summary';
export type { StatusResult, FeedStatus } from '../status/summary';
export type { MemoryEntry } from '../domain/memory';
export type { DriftItem, DriftReport } from '../domain/drift';
export type { Check } from '../rules/checks';
import type { CriticFinding, RelationshipNote } from '../domain/review';
export type { CriticFinding, RelationshipNote } from '../domain/review';

export type { FeedMeta, RunRecord, RunRow, RowStatus, SignoffState, SignoffView, FileSignoffView } from '../domain/feed';
import type { SignoffState, SignoffView } from '../domain/feed';
export type { FileSpec } from '../domain/spec';

export interface AppInfo {
  app: 'SpecSmith';
  version: string;
  serverTime: string;
  accountId: string | null;
  cloudId: string | null;
  moduleKey: string | null;
  siteUrl: string | null;
}

/* ---------- Phase 0 spikes (removed once Week 1 lands) ---------- */

export type StepStatus = 'pass' | 'fail' | 'dry-run' | 'skip';

export interface SpikeStep {
  step: string;
  status: StepStatus;
  detail: string;
  ms: number;
}

export interface SpikeReport {
  spike: string;
  startedAt: string;
  totalMs: number;
  steps: SpikeStep[];
  links: { label: string; url: string }[];
}

export interface Targets {
  spaces: { id: string; key: string; name: string }[];
  projects: { id: string; key: string; name: string; style: string }[];
  errors: string[];
}

export interface QueueStatus {
  jobId: string;
  stats: { success: number; inProgress: number; failed: number } | null;
  records: { eventIndex: number; sleptSeconds: number; finishedAt: string; argKeys: string }[];
  error: string | null;
}

export type SpecSmithApi = {
  getAppInfo: () => AppInfo;
  listSpaces: () => Targets;
  listFeeds: () => FeedMeta[];
  deleteFeed: (p: { feedId: string }) => { ok: true };
  getFeed: (p: { feedId: string }) => { meta: FeedMeta; files: FileSpec[] };
  saveFeed: (p: { feedId: string | null; name: string; fileNames: string[]; relationships: Relationship[] }) => FeedMeta;
  saveFile: (p: { feedId: string; spec: FileSpec }) => { ok: true };
  publishFeed: (p: { feedId: string; spaceKey: string; dryRun: boolean }) => RunRecord;
  planFeedStories: (p: { feedId: string; projectKey: string; dryRun: boolean }) => RunRecord;
  listRuns: (p: { feedId: string }) => RunRecord[];
  listSuggestions: (p: { feedId: string }) => Suggestion[];
  decideSuggestions: (p: { feedId: string; ids: string[]; status: 'accepted' | 'rejected' }) => Suggestion[];
  getTestPlan: (p: { feedId: string }) => { checks: Check[]; wording: Record<string, TestWording>; pending: TestWording[] };
  decideTestWording: (p: { feedId: string; ids: string[]; status: 'accepted' | 'rejected' }) => { ok: true };
  recordDrift: (p: { feedId: string; items: DriftItem[] }) => DriftReport;
  getDrift: (p: { feedId: string }) => DriftReport[];
  decideChangeSummary: (p: { feedId: string; toVersion: number; status: 'accepted' | 'rejected' }) => DriftReport[];
  lookupMemory: (p: { signatures: string[] }) => Record<string, MemoryEntry>;
  searchLibrary: (p: { q: string }) => MemoryEntry[];
  /** F16: status for the macro / issue panel; the feed comes from the host page or issue. */
  getStatus: () => StatusResult;
  getSignoff: (p: { feedId: string }) => SignoffView;
  setSignoff: (p: { feedId: string; file: string; state: SignoffState; reviewer?: string | null; note?: string }) => SignoffView;
  completeSignoff: (p: { feedId: string; dryRun: boolean }) => RunRecord;
  getReview: (p: { feedId: string }) => { notes: RelationshipNote[]; findings: CriticFinding[] };
  decideLinkNote: (p: { feedId: string; relationshipId: string; status: 'accepted' | 'rejected' }) => RelationshipNote[];
  decideFindings: (p: { feedId: string; ids: string[]; status: 'accepted' | 'dismissed' }) => CriticFinding[];
  listTargets: () => Targets;
  spikeConfluence: (p: { spaceKey: string; dryRun: boolean }) => SpikeReport;
  spikeJira: (p: { projectKey: string; dryRun: boolean; pageUrl: string | null }) => SpikeReport;
  spikeStorage: () => SpikeReport;
  spikeQueueStart: (p: { events: number; longSleepSeconds: number }) => { jobId: string };
  spikeQueueStatus: (p: { jobId: string }) => QueueStatus;
};

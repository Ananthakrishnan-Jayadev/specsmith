import { makeInvoke } from '@forge/bridge';
import type { SpecSmithApi } from '../../../src/shared/api';

export type { StatusResult, AppInfo, Check, CriticFinding, RelationshipNote, DriftItem, DriftReport, MemoryEntry, FeedMeta, Suggestion, TestWording, FileSpec, QueueStatus, RunRecord, SignoffState, SignoffView, RunRow, SpikeReport, Targets } from '../../../src/shared/api';

/** Typed against the backend resolver: wrong keys or shapes fail to compile. */
export const api = makeInvoke<SpecSmithApi>();

export const getAppInfo = () => api('getAppInfo');

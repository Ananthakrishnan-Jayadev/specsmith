import { makeResolver } from '@forge/resolver';
import type { SpecSmithApi } from '../shared/api';
import { buildAppInfo } from './app-info';
import { listTargets } from '../spikes/targets';
import { spikeConfluence } from '../spikes/confluence';
import { spikeJira } from '../spikes/jira';
import { spikeStorage } from '../spikes/storage';
import { queueStatus, startQueueSpike } from '../spikes/queue';
import { getSignoff, setSignoff, completeSignoff, lookupMemory, searchLibrary, decideSuggestions, decideTestWording, getTestPlan, recordDrift, getDrift, decideChangeSummary, deleteFeed, getFeed, listFeeds, listSuggestions, listRuns, planFeedStories, publishFeed, saveFeed, saveFile } from './feeds';
import { getStatus } from './status';
import { getReview, decideLinkNote, decideFindings } from './agents';

const accountOf = (context: Record<string, unknown>): string | null =>
  typeof context['accountId'] === 'string' ? context['accountId'] : null;

const siteUrlOf = (context: Record<string, unknown>): string | null =>
  typeof context['siteUrl'] === 'string' ? context['siteUrl'] : null;

/**
 * Backend for the SpecSmith Custom UI. Each key must match SpecSmithApi.
 * Handlers stay thin: they unpack the request and call other modules.
 */
export const handler = makeResolver<SpecSmithApi>({
  getAppInfo: ({ context }) => buildAppInfo(context, new Date()),
  getStatus: ({ context }) => getStatus(context),
  listTargets: () => listTargets(),
  listSpaces: () => listTargets(),
  listFeeds: () => listFeeds(),
  deleteFeed: ({ payload }) => deleteFeed(payload),
  getFeed: ({ payload }) => getFeed(payload),
  saveFeed: ({ payload }) => saveFeed(payload),
  saveFile: ({ payload }) => saveFile(payload),
  publishFeed: ({ payload, context }) => publishFeed(payload, { accountId: accountOf(context), siteUrl: siteUrlOf(context) }),
  planFeedStories: ({ payload, context }) => planFeedStories(payload, { accountId: accountOf(context), siteUrl: siteUrlOf(context) }),
  listRuns: ({ payload }) => listRuns(payload),
  listSuggestions: ({ payload }) => listSuggestions(payload),
  decideSuggestions: ({ payload }) => decideSuggestions(payload),
  getTestPlan: ({ payload }) => getTestPlan(payload),
  decideTestWording: ({ payload }) => decideTestWording(payload),
  recordDrift: ({ payload }) => recordDrift(payload),
  lookupMemory: ({ payload }) => lookupMemory(payload),
  searchLibrary: ({ payload }) => searchLibrary(payload),
  getDrift: ({ payload }) => getDrift(payload),
  decideChangeSummary: ({ payload }) => decideChangeSummary(payload),
  getSignoff: ({ payload }) => getSignoff(payload),
  setSignoff: ({ payload, context }) => setSignoff(payload, { accountId: accountOf(context) }),
  completeSignoff: ({ payload, context }) => completeSignoff(payload, { accountId: accountOf(context), siteUrl: siteUrlOf(context) }),
  getReview: ({ payload }) => getReview(payload),
  decideLinkNote: ({ payload }) => decideLinkNote(payload),
  decideFindings: ({ payload }) => decideFindings(payload),
  spikeConfluence: ({ payload, context }) => spikeConfluence(payload.spaceKey, payload.dryRun, siteUrlOf(context)),
  spikeJira: ({ payload, context }) => spikeJira(payload.projectKey, payload.dryRun, payload.pageUrl, siteUrlOf(context)),
  spikeStorage: () => spikeStorage(),
  spikeQueueStart: ({ payload }) => startQueueSpike(payload.events, payload.longSleepSeconds),
  spikeQueueStatus: ({ payload }) => queueStatus(payload.jobId),
});

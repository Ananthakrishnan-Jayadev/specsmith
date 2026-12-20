/**
 * Gatekeeper (F15): moves the "Requirements sign-off" story to a Done-category
 * status once every file is approved. One row; fails closed when the target
 * transition is missing or ambiguous. Nothing else on the issue is touched.
 */
import type { IssueRef, RunRow } from '../domain/feed';
import type { JiraPort } from './jira-port';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function completeSignoffStory(port: JiraPort, ref: IssueRef | undefined, opts: { dryRun: boolean }): Promise<RunRow> {
  const target = `Story: requirements sign-off${ref ? ` (${ref.key})` : ''}`;
  const failed = (message: string): RunRow => ({ target, action: 'none', status: 'failed', message });
  if (!ref) return failed('This feed has no "Requirements sign-off" story yet. Plan the stories in Jira first.');
  const url = port.browseUrl(ref.key);
  const base = { target, id: ref.key, ...(url ? { url } : {}) };
  try {
    const status = await port.getStatus(ref.key);
    if (!status) return failed(`${ref.key} was not found or you cannot see it.`);
    if (status.category === 'done') return { ...base, action: 'skip', status: 'skipped', message: `${ref.key} is already ${status.name}.` };
    const done = (await port.getTransitions(ref.key)).filter((t) => t.toCategory === 'done');
    const targets = [...new Set(done.map((t) => t.toName))];
    const pick = done[0];
    if (!pick) return failed(`${ref.key} (${status.name}) has no transition to a Done status. Move it by hand in Jira.`);
    if (targets.length > 1) return failed(`${ref.key} can move to several Done statuses (${targets.join(', ')}). Refusing to guess; move it by hand in Jira.`);
    if (opts.dryRun) return { ...base, action: 'update', status: 'dry-run', message: `Will move ${ref.key} from ${status.name} to ${pick.toName} ("${pick.name}").` };
    await port.transitionIssue(ref.key, pick.id);
    return { ...base, action: 'update', status: 'updated', message: `Moved ${ref.key} from ${status.name} to ${pick.toName}.` };
  } catch (e) {
    return failed(`${ref.key}: ${errText(e)}`);
  }
}

/** F15: review and sign-off state machine. Pure; the resolver stores the result. */
import type { FeedMeta, FileSignoff, SignoffState } from '../domain/feed';
import type { FileSpec } from '../domain/spec';
import { sha256 } from '../gatekeeper/publish';

export const NEXT_STATES: Record<SignoffState, SignoffState[]> = {
  draft: ['in-review'],
  'in-review': ['approved', 'changes-requested'],
  'changes-requested': ['in-review'],
  approved: ['in-review'], // reopen
};

export const NOTE_MAX = 500;
export const REVIEWER_MAX = 100;

export const stateOf = (meta: FeedMeta, file: string): SignoffState => meta.signoff?.[file]?.state ?? 'draft';

/** Hash of the decided values only (not profiles or evidence), so re-profiling the same spec doesn't count as a change. */
export function specHash(spec: FileSpec): string {
  const cols = [...spec.columns].sort((a, b) => a.position - b.position).map((c) => [
    c.sourceName, c.targetName.value, c.type.value, c.nullable.value, c.primaryKey.value, c.pii.value, c.description.value,
  ]);
  return sha256(JSON.stringify([spec.tableName.value, cols]));
}

/** Approved, but the spec has changed since. */
export const changedSinceApproval = (s: FileSignoff | undefined, spec: FileSpec | undefined): boolean =>
  s?.state === 'approved' && !!spec && s.approvedHash !== specHash(spec);

export function allApproved(meta: FeedMeta, files: FileSpec[]): boolean {
  return meta.files.length > 0 && meta.files.every((name) => {
    const s = meta.signoff?.[name];
    const spec = files.find((f) => f.fileName === name);
    return s?.state === 'approved' && !!spec && !changedSinceApproval(s, spec);
  });
}

export interface SignoffRequest {
  state: SignoffState;
  reviewer?: string | null;
  note?: string;
}

/** Validates a transition and returns the new record. Throws a reviewer-readable error (fail closed). */
export function transition(current: FileSignoff | undefined, req: SignoffRequest, spec: FileSpec, actor: string | null, at: string): FileSignoff {
  const from = current?.state ?? 'draft';
  if (!NEXT_STATES[from].includes(req.state)) {
    throw new Error(`Cannot move ${spec.fileName} from ${from} to ${req.state}. Allowed: ${NEXT_STATES[from].join(', ')}.`);
  }
  const reviewer = req.reviewer === undefined ? (current?.reviewer ?? null) : (req.reviewer?.trim() || null);
  if (reviewer && reviewer.length > REVIEWER_MAX) throw new Error(`Reviewer must be at most ${REVIEWER_MAX} characters.`);
  const note = req.note?.trim() ?? '';
  if (note.length > NOTE_MAX) throw new Error(`Note must be at most ${NOTE_MAX} characters.`);
  if (req.state === 'in-review' && !reviewer) throw new Error(`Name a reviewer before sending ${spec.fileName} for review.`);
  if (req.state === 'changes-requested' && !note) throw new Error('Say what needs changing in the note.');
  return {
    state: req.state,
    reviewer,
    updatedBy: actor,
    updatedAt: at,
    ...(note ? { note } : {}),
    ...(req.state === 'approved' ? { approvedHash: specHash(spec) } : {}),
  };
}

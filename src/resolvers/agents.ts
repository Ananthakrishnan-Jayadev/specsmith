/** Review of Link Scout notes (F8) and Spec Critic findings (F9). Both are advisory; deciding never changes spec values. */
import type { CriticFinding, RelationshipNote } from '../domain/review';
import { FeedRepo } from '../storage/feeds';
import { forgeKV } from '../storage/forge-kv';

const repo = () => new FeedRepo(forgeKV);

export async function getReview(p: { feedId: string }): Promise<{ notes: RelationshipNote[]; findings: CriticFinding[] }> {
  const r = repo();
  return { notes: await r.getLinkNotes(p.feedId), findings: await r.getFindings(p.feedId) };
}

/** Accept replaces the accepted note for that relationship; reject drops the draft. */
export async function decideLinkNote(p: { feedId: string; relationshipId: string; status: 'accepted' | 'rejected' }): Promise<RelationshipNote[]> {
  const r = repo();
  const notes = await r.getLinkNotes(p.feedId);
  const draft = notes.find((n) => n.relationshipId === p.relationshipId && n.status === 'pending');
  if (!draft) return notes;
  const rest = notes.filter((n) => n.relationshipId !== p.relationshipId || (p.status === 'rejected' && n.status === 'accepted'));
  const next = p.status === 'accepted' ? [...rest, { ...draft, status: 'accepted' as const }] : rest;
  await r.putLinkNotes(p.feedId, next);
  return next;
}

/** Accept keeps a finding as a review note; dismiss removes it (pending or accepted). */
export async function decideFindings(p: { feedId: string; ids: string[]; status: 'accepted' | 'dismissed' }): Promise<CriticFinding[]> {
  const r = repo();
  const ids = new Set(p.ids);
  const next = (await r.getFindings(p.feedId)).flatMap((f) => (!ids.has(f.id) ? [f] : p.status === 'accepted' ? [{ ...f, status: 'accepted' as const }] : []));
  await r.putFindings(p.feedId, next);
  return next;
}

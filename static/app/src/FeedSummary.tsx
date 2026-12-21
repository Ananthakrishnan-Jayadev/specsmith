/** "Where this feed stands": one card from spec → sign-off → Confluence → Jira, with the next step. */
import type { ReactNode } from 'react';
import type { FeedMeta, FileSpec } from './api';
import { specStats } from '../../../src/spec/edit';

export function FeedSummary({ feed, specs }: { feed: FeedMeta | null; specs: FileSpec[] }) {
  const stats = specs.map(specStats);
  const sum = (k: 'columns' | 'tbd' | 'errors' | 'pii' | 'pci') => stats.reduce((n, s) => n + s[k], 0);
  const approved = specs.filter((s) => feed?.signoff?.[s.fileName]?.state === 'approved').length;
  const parent = feed?.confluence?.parent;
  const stories = Object.keys(feed?.jira?.stories ?? {}).length;

  const steps: { label: string; done: boolean; detail: ReactNode }[] = [
    { label: 'Spec', done: sum('tbd') === 0 && sum('errors') === 0, detail: `${specs.length} files · ${sum('columns')} columns · ${sum('tbd')} TBD · ${sum('errors')} errors · ${sum('pii') + sum('pci')} sensitive` },
    { label: 'Saved', done: !!feed, detail: feed ? `${feed.feedId} · v${feed.version ?? 1}` : 'Not saved yet' },
    { label: 'Sign-off', done: specs.length > 0 && approved === specs.length, detail: `${approved} of ${specs.length} files approved` },
    { label: 'Confluence', done: !!parent, detail: parent ? <a href={parent.url} target="_blank" rel="noreferrer" className="link">Published to {feed?.confluence?.spaceKey} ↗</a> : 'Not published' },
    { label: 'Jira', done: stories > 0, detail: stories > 0 ? `${stories} issues in ${feed?.jira?.projectKey}` : 'No stories yet' },
  ];
  const next = steps.find((s) => !s.done);

  return (
    <section className="summary-card" aria-label="Feed summary">
      <ol className="summary-steps">
        {steps.map((s) => (
          <li key={s.label} className={s.done ? 'summary-done' : 'summary-todo'}>
            <span className="summary-mark" aria-hidden="true">{s.done ? '✓' : '•'}</span>
            <strong>{s.label}</strong>
            <span className="muted">{s.detail}</span>
          </li>
        ))}
      </ol>
      <p className="muted">{next ? `Next: ${next.label === 'Spec' ? 'resolve TBD values and errors in the grid' : next.label === 'Saved' ? 'save the feed' : next.label === 'Sign-off' ? 'get each file approved below' : next.label === 'Confluence' ? 'publish the spec' : 'create the Jira stories'}.` : 'Every step is done.'}</p>
    </section>
  );
}

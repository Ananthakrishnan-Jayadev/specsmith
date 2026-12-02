/** F13: one change story per impacted table and version, added as extra Story Planner templates. */
import type { StoryTemplatesConfig } from '../config';
import type { DriftReport } from '../domain/drift';

// Story templates treat {x} as placeholders; value patterns like 9{5} must not trigger that.
const plain = (s: string) => s.replace(/\{/g, '(').replace(/\}/g, ')');

export function withChangeStories(base: StoryTemplatesConfig, reports: DriftReport[]): StoryTemplatesConfig {
  const extra = reports.flatMap((r) => {
    const tables = [...new Set(r.items.filter((i) => i.severity !== 'info').map((i) => i.table))].sort();
    return tables.map((table) => {
      const items = r.items.filter((i) => i.table === table && i.severity !== 'info');
      return {
        key: `change-v${r.toVersion}-${table}`,
        summary: `{feedName}: apply v${r.toVersion} changes to ${plain(table)}`,
        points: items.some((i) => i.severity === 'breaking') ? 5 : 2,
        blockedBy: [],
        context: plain(`Version ${r.toVersion} of the extract changed the ${table} table (${items.length} change(s)). Update the loads, tests and downstream consumers. Details are on the change report page.`),
        acceptanceCriteria: items.map((i) => plain(`${i.id} ${i.column || table}: ${i.kind}${i.before ? ` from ${i.before}` : ''}${i.after ? ` to ${i.after}` : ''} is handled`)),
      };
    });
  });
  return extra.length ? { ...base, stories: [...base.stories, ...extra] } : base;
}

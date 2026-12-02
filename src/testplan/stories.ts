/** F10: one Jira test issue per table, added as extra story templates so the Story Planner gatekeeper writes them. */
import type { StoryTemplatesConfig, TestPlanConfig } from '../config';
import type { TestWording } from '../domain/test-plan';
import type { Check } from '../rules/checks';

export const testStoryKey = (table: string) => `tests-${table}`;
// Story templates treat {x} as placeholders; data must never contain braces.
const plain = (s: string) => s.replace(/[{}]/g, '');

export function withTestStories(base: StoryTemplatesConfig, cfg: TestPlanConfig, checks: Check[], wording: Record<string, TestWording>): StoryTemplatesConfig {
  if (cfg.jiraIssues === 'none') return base;
  const tables = [...new Set(checks.map((c) => c.table))].sort();
  const extra = tables.map((table) => {
    const mine = checks.filter((c) => c.table === table);
    const shown = mine.slice(0, cfg.maxChecksPerIssue).map((c) => plain(`${c.id}: ${wording[c.id]?.expected ?? c.expected}`));
    if (mine.length > shown.length) shown.push(`…and ${mine.length - shown.length} more on the test plan page`);
    return {
      key: testStoryKey(table),
      summary: `{feedName}: test ${plain(table)}`,
      points: 3,
      blockedBy: ['test-design'],
      context: plain(`Run the ${mine.length} rule-decided checks for the ${table} table. Steps and the traceability matrix are on the test plan page.`),
      acceptanceCriteria: shown,
    };
  });
  return { ...base, stories: [...base.stories, ...extra] };
}

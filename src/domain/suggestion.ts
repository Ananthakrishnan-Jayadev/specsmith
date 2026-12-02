/** AI output is only ever a pending suggestion until a reviewer accepts it (core rule 1). */
export type SuggestionField = 'description' | 'pii';
export type SuggestionStatus = 'pending' | 'accepted' | 'rejected';

export interface Suggestion {
  /** agent:file:column:field, so a newer suggestion replaces an older pending one. */
  id: string;
  agent: string;
  file: string;
  column: string;
  field: SuggestionField;
  value: string;
  /** For pii: optional category, e.g. "email". */
  category?: string;
  evidence: string;
  createdAt: string;
  status: SuggestionStatus;
}

export const suggestionId = (agent: string, file: string, column: string, field: string) => `${agent}:${file}:${column}:${field}`;

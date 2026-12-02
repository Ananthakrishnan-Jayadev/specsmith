/** Human-readable wording for a rule-decided check (F10). AI wording is pending until accepted. */
export interface TestWording {
  checkId: string;
  title: string;
  steps: string[];
  expected: string;
  source: 'rules' | 'ai';
  status: 'pending' | 'accepted' | 'rejected';
  agent?: string;
  createdAt?: string;
}

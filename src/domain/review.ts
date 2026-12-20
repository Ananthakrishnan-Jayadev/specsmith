/** Advisory agent output (F8 Link Scout, F9 Spec Critic). Pending until a reviewer accepts it; never changes spec values. */
export type ReviewStatus = 'pending' | 'accepted';

export interface RelationshipNote {
  relationshipId: string;
  note: string;
  confidence: 'high' | 'medium' | 'low';
  status: ReviewStatus;
  agent: 'link-scout';
  createdAt: string;
}

export interface CriticFinding {
  /** file|column|message, so the same finding saved twice is stored once. */
  id: string;
  file: string;
  /** null = a file-level finding. */
  column: string | null;
  severity: 'info' | 'warning';
  message: string;
  status: ReviewStatus;
  agent: 'spec-critic';
  createdAt: string;
}

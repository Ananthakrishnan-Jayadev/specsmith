/** F13 schema drift between two versions of a feed. */
export type DriftKind = 'file-added' | 'added' | 'removed' | 'renamed' | 'type' | 'length' | 'nullability' | 'pii' | 'pattern';
export type DriftSeverity = 'breaking' | 'review' | 'info';

export interface DriftItem {
  /** D1, D2, … in report order; agents cite these. */
  id: string;
  file: string;
  table: string;
  /** Source column (the new name for renames); '' for file-level items. */
  column: string;
  kind: DriftKind;
  before: string;
  after: string;
  severity: DriftSeverity;
}

export interface ChangeSummary {
  text: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}

export interface DriftReport {
  fromVersion: number;
  toVersion: number;
  createdAt: string;
  items: DriftItem[];
  /** Change Analyst draft; published only once accepted. */
  summary?: ChangeSummary;
}

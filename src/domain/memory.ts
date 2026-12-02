/** F14 spec memory: human-approved column definitions, reusable across feeds. */
import type { PiiSpec } from './spec';

export interface MemoryOrigin {
  feedId: string;
  feedName: string;
  table: string;
  column: string;
  approvedAt: string;
}

export interface MemoryEntry {
  /** targetName|typeFamily */
  signature: string;
  name: string;
  typeFamily: string;
  description?: { value: string } & MemoryOrigin;
  pii?: { value: PiiSpec } & MemoryOrigin;
  /** Where this column has been approved (most recent first, capped). */
  uses: MemoryOrigin[];
}

export type Library = Record<string, MemoryEntry>;

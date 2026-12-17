export type VisitOutcome =
  | 'Successful'
  | 'No One Available'
  | 'Shop Closed'
  | 'Follow-up Required';

export const VISIT_OUTCOMES: readonly VisitOutcome[] = [
  'Successful',
  'No One Available',
  'Shop Closed',
  'Follow-up Required',
] as const;

export type SyncStatus = 'pending' | 'synced' | 'failed';

export interface Visit {
  id: string;
  shopName: string;
  outcome: VisitOutcome;
  notes: string;
  photoUri?: string;
  createdAt: string;
  syncStatus: SyncStatus;
  syncedAt?: string;
  lastError?: string;
  retryCount: number;
}

export interface CreateVisitInput {
  shopName: string;
  outcome: VisitOutcome;
  notes?: string;
  photoUri?: string;
}

/**
 * Wire payload sent to the remote sync API.
 */
export interface VisitSyncPayload {
  id: string;
  shopName: string;
  outcome: VisitOutcome;
  notes: string;
  photoUri?: string;
  createdAt: string;
  syncStatus: SyncStatus;
}

export interface SyncBatchResult {
  attempted: number;
  synced: number;
  failed: number;
  skippedOffline: boolean;
  alreadyRunning: boolean;
}

export interface VisitStats {
  totalToday: number;
  pendingCount: number;
  failedCount: number;
  syncedTodayCount: number;
}

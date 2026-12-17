import NetInfo from '@react-native-community/netinfo';
import { mockVisitApi, type MockVisitApi } from './mockApi';
import { storageService, type StorageService } from './storageService';
import type { SyncBatchResult, Visit, VisitSyncPayload } from '../types/Visit';

export type ConnectivityChecker = () => Promise<boolean>;

export interface SyncStateSnapshot {
  isSyncing: boolean;
  syncingVisitId: string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
}

type SyncStateListener = (snapshot: SyncStateSnapshot) => void;

export async function defaultConnectivityChecker(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return Boolean(state.isConnected) && state.isInternetReachable !== false;
  } catch {
    return false;
  }
}

function toSyncPayload(visit: Visit): VisitSyncPayload {
  return {
    id: visit.id,
    shopName: visit.shopName,
    outcome: visit.outcome,
    notes: visit.notes,
    createdAt: visit.createdAt,
    syncStatus: visit.syncStatus,
  };
}

export class SyncService {
  private readonly storage: StorageService;
  private readonly api: MockVisitApi;
  private readonly checkOnline: ConnectivityChecker;
  private readonly stateListeners = new Set<SyncStateListener>();

  private activeSyncPromise: Promise<SyncBatchResult> | null = null;
  private state: SyncStateSnapshot = {
    isSyncing: false,
    syncingVisitId: null,
    lastSyncedAt: null,
    lastSyncError: null,
  };

  constructor(
    storage: StorageService = storageService,
    api: MockVisitApi = mockVisitApi,
    checkOnline: ConnectivityChecker = defaultConnectivityChecker,
  ) {
    this.storage = storage;
    this.api = api;
    this.checkOnline = checkOnline;
  }

  getState(): SyncStateSnapshot {
    return { ...this.state };
  }

  subscribe(listener: SyncStateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.getState());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private updateState(partial: Partial<SyncStateSnapshot>): void {
    this.state = {
      ...this.state,
      ...partial,
    };
    const snapshot = this.getState();
    this.stateListeners.forEach(listener => listener(snapshot));
  }

  /**
   * Synchronizes all pending and failed visits to the remote API.
   * Concurrent calls are coalesced/blocked so duplicate requests are never fired.
   */
  async syncAllPending(): Promise<SyncBatchResult> {
    if (this.activeSyncPromise) {
      return {
        attempted: 0,
        synced: 0,
        failed: 0,
        skippedOffline: false,
        alreadyRunning: true,
      };
    }

    const runSync = async (): Promise<SyncBatchResult> => {
      const online = await this.checkOnline();
      if (!online) {
        this.updateState({
          isSyncing: false,
          syncingVisitId: null,
          lastSyncError: 'Device is offline. Visits remain safely stored locally.',
        });
        return {
          attempted: 0,
          synced: 0,
          failed: 0,
          skippedOffline: true,
          alreadyRunning: false,
        };
      }

      const unsynced = this.storage.getUnsyncedVisits();
      if (unsynced.length === 0) {
        this.updateState({
          isSyncing: false,
          syncingVisitId: null,
          lastSyncError: null,
        });
        return {
          attempted: 0,
          synced: 0,
          failed: 0,
          skippedOffline: false,
          alreadyRunning: false,
        };
      }

      this.updateState({
        isSyncing: true,
        syncingVisitId: null,
        lastSyncError: null,
      });

      let syncedCount = 0;
      let failedCount = 0;
      let lastErrorMessage: string | null = null;

      for (const visit of unsynced) {
        const stillOnline = await this.checkOnline();
        if (!stillOnline) {
          lastErrorMessage = 'Connection lost during sync. Remaining visits kept locally.';
          break;
        }

        this.updateState({ syncingVisitId: visit.id });
        const ok = await this.syncSingleVisitInternal(visit);
        if (ok) {
          syncedCount += 1;
        } else {
          failedCount += 1;
          const updated = this.storage.getVisitById(visit.id);
          lastErrorMessage =
            updated?.lastError ?? 'One or more visits failed to sync.';
        }
      }

      this.updateState({
        isSyncing: false,
        syncingVisitId: null,
        lastSyncedAt:
          syncedCount > 0 ? new Date().toISOString() : this.state.lastSyncedAt,
        lastSyncError: failedCount > 0 ? lastErrorMessage : null,
      });

      return {
        attempted: syncedCount + failedCount,
        synced: syncedCount,
        failed: failedCount,
        skippedOffline: false,
        alreadyRunning: false,
      };
    };

    this.activeSyncPromise = runSync().finally(() => {
      this.activeSyncPromise = null;
    });

    return this.activeSyncPromise;
  }

  /**
   * Retries synchronization for a single visit by ID.
   */
  async retryVisit(visitId: string): Promise<boolean> {
    if (this.activeSyncPromise) {
      await this.activeSyncPromise;
    }

    const visit = this.storage.getVisitById(visitId);
    if (!visit) {
      return false;
    }

    if (visit.syncStatus === 'synced') {
      return true;
    }

    const online = await this.checkOnline();
    if (!online) {
      this.updateState({
        lastSyncError: 'Cannot retry while offline. Visit remains saved locally.',
      });
      return false;
    }

    this.updateState({
      isSyncing: true,
      syncingVisitId: visitId,
      lastSyncError: null,
    });

    try {
      const ok = await this.syncSingleVisitInternal(visit);
      const updated = this.storage.getVisitById(visitId);
      this.updateState({
        isSyncing: false,
        syncingVisitId: null,
        lastSyncedAt: ok ? new Date().toISOString() : this.state.lastSyncedAt,
        lastSyncError: ok ? null : updated?.lastError ?? 'Retry failed.',
      });
      return ok;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unexpected sync error.';
      this.updateState({
        isSyncing: false,
        syncingVisitId: null,
        lastSyncError: message,
      });
      return false;
    }
  }

  private async syncSingleVisitInternal(visit: Visit): Promise<boolean> {
    try {
      const response = await this.api.syncVisit(toSyncPayload(visit));
      this.storage.markVisitSynced(visit.id, response.syncedAt);
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Network request failed.';
      this.storage.markVisitFailed(visit.id, message);
      return false;
    }
  }
}

export const syncService = new SyncService();

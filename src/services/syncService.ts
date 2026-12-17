import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { mockVisitApi, type MockVisitApi } from './mockApi';
import { storageService, type StorageService } from './storageService';
import type { SyncBatchResult, Visit, VisitSyncPayload } from '../types/Visit';

export type ConnectivityChecker = () => Promise<boolean>;

export interface BackoffOptions {
  baseDelayMs: number;
  maxDelayMs: number;
  maxAutoRetries: number;
  jitterRatio: number;
}

export interface SyncServiceOptions {
  backoff?: Partial<BackoffOptions>;
  autoRetry?: boolean;
}

export interface SyncStateSnapshot {
  isSyncing: boolean;
  syncingVisitId: string | null;
  syncProgress: { current: number; total: number } | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  nextRetryAt: string | null;
  autoRetryAttempt: number;
}

type SyncStateListener = (snapshot: SyncStateSnapshot) => void;

export const DEFAULT_BACKOFF_OPTIONS: BackoffOptions = {
  baseDelayMs: 2000,
  maxDelayMs: 30000,
  maxAutoRetries: 5,
  jitterRatio: 0.2,
};

export function parseNetInfoOnline(state: NetInfoState): boolean {
  return Boolean(state.isConnected) && state.isInternetReachable !== false;
}

export async function defaultConnectivityChecker(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return parseNetInfoOnline(state);
  } catch {
    return false;
  }
}

export function calculateBackoffDelayMs(
  retryCount: number,
  options: BackoffOptions = DEFAULT_BACKOFF_OPTIONS,
  randomValue: number = Math.random(),
): number {
  const exponent = Math.max(0, retryCount - 1);
  const exponentialDelay = Math.min(
    options.maxDelayMs,
    options.baseDelayMs * Math.pow(2, exponent),
  );
  const clampedRandom = Math.max(0, Math.min(1, randomValue));
  const jitter = exponentialDelay * options.jitterRatio * clampedRandom;
  return Math.round(exponentialDelay + jitter);
}

function toSyncPayload(visit: Visit): VisitSyncPayload {
  return {
    id: visit.id,
    shopName: visit.shopName,
    outcome: visit.outcome,
    notes: visit.notes,
    ...(visit.photoUri ? { photoUri: visit.photoUri } : {}),
    createdAt: visit.createdAt,
    syncStatus: visit.syncStatus,
  };
}

export class SyncService {
  private readonly storage: StorageService;
  private readonly api: MockVisitApi;
  private readonly checkOnline: ConnectivityChecker;
  private readonly backoff: BackoffOptions;
  private readonly autoRetryEnabled: boolean;
  private readonly stateListeners = new Set<SyncStateListener>();
  private readonly inFlightVisitIds = new Set<string>();

  private activeSyncPromise: Promise<SyncBatchResult> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastKnownOnline: boolean | null = null;

  private state: SyncStateSnapshot = {
    isSyncing: false,
    syncingVisitId: null,
    syncProgress: null,
    lastSyncedAt: null,
    lastSyncError: null,
    nextRetryAt: null,
    autoRetryAttempt: 0,
  };

  constructor(
    storage: StorageService = storageService,
    api: MockVisitApi = mockVisitApi,
    checkOnline: ConnectivityChecker = defaultConnectivityChecker,
    options: SyncServiceOptions = {},
  ) {
    this.storage = storage;
    this.api = api;
    this.checkOnline = checkOnline;
    this.backoff = {
      ...DEFAULT_BACKOFF_OPTIONS,
      ...options.backoff,
    };
    this.autoRetryEnabled = options.autoRetry ?? true;
  }

  getState(): SyncStateSnapshot {
    return {
      ...this.state,
      syncProgress: this.state.syncProgress
        ? { ...this.state.syncProgress }
        : null,
    };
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

  private clearScheduledRetry(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  /**
   * Cancels any scheduled backoff retry timers. Call during teardown or in tests.
   */
  dispose(): void {
    this.clearScheduledRetry();
    this.updateState({
      nextRetryAt: null,
      autoRetryAttempt: 0,
    });
  }

  /**
   * Subscribes directly to NetInfo connectivity events and automatically triggers
   * synchronization whenever connectivity is restored.
   */
  startNetworkMonitoring(): () => void {
    let active = true;

    NetInfo.fetch()
      .then(state => {
        if (active) {
          this.handleConnectivityChange(parseNetInfoOnline(state));
        }
      })
      .catch(() => { });

    const unsubscribe = NetInfo.addEventListener(state => {
      if (active) {
        this.handleConnectivityChange(parseNetInfoOnline(state));
      }
    });

    return () => {
      active = false;
      unsubscribe();
      this.clearScheduledRetry();
    };
  }

  /**
   * Notifies the sync service of connectivity changes (e.g., from NetInfo).
   * Cancels backoff timers while offline and triggers sync when connectivity returns.
   */
  handleConnectivityChange(isOnline: boolean): void {
    const previous = this.lastKnownOnline;
    this.lastKnownOnline = isOnline;

    if (!isOnline) {
      this.clearScheduledRetry();
      this.updateState({
        nextRetryAt: null,
        autoRetryAttempt: 0,
      });
      return;
    }

    const transitionedOnline = previous === null || !previous;
    if (transitionedOnline && this.storage.getUnsyncedVisits().length > 0) {
      this.clearScheduledRetry();
      this.syncAllPending().catch(() => { });
    }
  }

  /**
   * Synchronizes all pending and failed visits to the remote API.
   * Concurrent calls are coalesced so duplicate requests are never fired.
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

    this.clearScheduledRetry();

    const runSync = async (): Promise<SyncBatchResult> => {
      const online = await this.checkOnline();
      if (!online) {
        this.updateState({
          isSyncing: false,
          syncingVisitId: null,
          syncProgress: null,
          nextRetryAt: null,
          autoRetryAttempt: 0,
          lastSyncError:
            'Device is offline. Visits remain safely stored locally.',
        });
        return {
          attempted: 0,
          synced: 0,
          failed: 0,
          skippedOffline: true,
          alreadyRunning: false,
        };
      }

        const initialUnsynced = this.storage.getUnsyncedVisits();
        if (initialUnsynced.length === 0) {
          this.updateState({
            isSyncing: false,
            syncingVisitId: null,
            syncProgress: null,
            nextRetryAt: null,
            autoRetryAttempt: 0,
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
          syncProgress: { current: 0, total: initialUnsynced.length },
          nextRetryAt: null,
          lastSyncError: null,
        });

        let syncedCount = 0;
        let failedCount = 0;
        let lastErrorMessage: string | null = null;
        let interruptedOffline = false;
        const attemptedIds = new Set<string>();

            let batchQueue = initialUnsynced;
            let processedIndex = 0;
            let totalInSession = batchQueue.length;

            while (batchQueue.length > 0 && !interruptedOffline) {
              for (const visit of batchQueue) {
                attemptedIds.add(visit.id);

                const stillOnline = await this.checkOnline();
                if (!stillOnline) {
                  interruptedOffline = true;
                  lastErrorMessage =
                    'Connection lost during sync. Remaining visits kept locally.';
                  break;
                }

                processedIndex += 1;
                this.updateState({
                  syncingVisitId: visit.id,
                  syncProgress: { current: processedIndex, total: totalInSession },
                });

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

              if (interruptedOffline) {
                break;
              }

              // Pick up any brand-new pending visits saved while this batch was in flight.
              batchQueue = this.storage
                .getUnsyncedVisits()
                .filter(
                  visit =>
                    visit.syncStatus === 'pending' && !attemptedIds.has(visit.id),
                );
              totalInSession += batchQueue.length;
            }

            const scheduleInfo =
              !interruptedOffline && failedCount > 0
                ? this.scheduleBackoffRetryIfEligible()
                : { nextRetryAt: null, attempt: 0 };

            this.updateState({
              isSyncing: false,
              syncingVisitId: null,
              syncProgress: null,
              lastSyncedAt:
                syncedCount > 0 ? new Date().toISOString() : this.state.lastSyncedAt,
              lastSyncError:
                interruptedOffline || failedCount > 0 ? lastErrorMessage : null,
              nextRetryAt: scheduleInfo.nextRetryAt,
              autoRetryAttempt: scheduleInfo.attempt,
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
   * Retries synchronization for a single visit by ID, using the shared mutex
   * so simultaneous batch and single-visit requests cannot collide.
   */
  async retryVisit(visitId: string): Promise < boolean > {
          if(this.activeSyncPromise) {
          await this.activeSyncPromise;
        }

        const visit = this.storage.getVisitById(visitId);
        if (!visit) {
          return false;
        }

        if (visit.syncStatus === 'synced') {
          return true;
        }

        this.clearScheduledRetry();

        const online = await this.checkOnline();
        if (!online) {
          this.updateState({
            nextRetryAt: null,
            autoRetryAttempt: 0,
            lastSyncError:
              'Cannot retry while offline. Visit remains saved locally.',
          });
          return false;
        }

        let retrySucceeded = false;

          const runSingle = async (): Promise<SyncBatchResult> => {
            this.updateState({
              isSyncing: true,
              syncingVisitId: visitId,
              syncProgress: { current: 1, total: 1 },
              nextRetryAt: null,
              lastSyncError: null,
            });

            try {
              retrySucceeded = await this.syncSingleVisitInternal(visit);
              const updated = this.storage.getVisitById(visitId);
              const scheduleInfo = retrySucceeded
                ? { nextRetryAt: null, attempt: 0 }
                : this.scheduleBackoffRetryIfEligible();

              this.updateState({
                isSyncing: false,
                syncingVisitId: null,
                syncProgress: null,
                lastSyncedAt: retrySucceeded
                  ? new Date().toISOString()
                  : this.state.lastSyncedAt,
                lastSyncError: retrySucceeded
                  ? null
                  : updated?.lastError ?? 'Retry failed.',
                nextRetryAt: scheduleInfo.nextRetryAt,
                autoRetryAttempt: scheduleInfo.attempt,
              });

              return {
                attempted: 1,
                synced: retrySucceeded ? 1 : 0,
                failed: retrySucceeded ? 0 : 1,
                skippedOffline: false,
                alreadyRunning: false,
              };
            } catch (error) {
              const message =
                error instanceof Error ? error.message : 'Unexpected sync error.';
              this.updateState({
                isSyncing: false,
                syncingVisitId: null,
                syncProgress: null,
                lastSyncError: message,
              });
              return {
                attempted: 1,
                synced: 0,
                failed: 1,
                skippedOffline: false,
                alreadyRunning: false,
              };
            }
          };

          this.activeSyncPromise = runSingle().finally(() => {
            this.activeSyncPromise = null;
          });

          await this.activeSyncPromise;
          return retrySucceeded;
        }

  private scheduleBackoffRetryIfEligible(): {
          nextRetryAt: string | null;
          attempt: number;
        } {
    if (!this.autoRetryEnabled || this.backoff.maxAutoRetries <= 0) {
      return { nextRetryAt: null, attempt: 0 };
    }

    const eligibleFailed = this.storage
      .getUnsyncedVisits()
      .filter(
        visit =>
          visit.syncStatus === 'failed' &&
          visit.retryCount > 0 &&
          visit.retryCount <= this.backoff.maxAutoRetries,
      );

    if (eligibleFailed.length === 0) {
      return { nextRetryAt: null, attempt: 0 };
    }

    const highestRetryCount = Math.max(
      ...eligibleFailed.map(visit => visit.retryCount),
    );
    const delayMs = calculateBackoffDelayMs(highestRetryCount, this.backoff);
    const nextRetryAt = new Date(Date.now() + delayMs).toISOString();

    this.clearScheduledRetry();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.syncAllPending().catch(() => { });
    }, delayMs);

    return {
      nextRetryAt,
      attempt: highestRetryCount,
    };
  }

  private async syncSingleVisitInternal(visit: Visit): Promise<boolean> {
    if (this.inFlightVisitIds.has(visit.id)) {
      return false;
    }

    const latestVisit = this.storage.getVisitById(visit.id);
    if (!latestVisit) {
      return false;
    }
    if (latestVisit.syncStatus === 'synced') {
      return true;
    }

    this.inFlightVisitIds.add(visit.id);
    try {
      const response = await this.api.syncVisit(toSyncPayload(latestVisit));
      this.storage.markVisitSynced(latestVisit.id, response.syncedAt);
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Network request failed.';
      this.storage.markVisitFailed(latestVisit.id, message);
      return false;
    } finally {
      this.inFlightVisitIds.delete(visit.id);
    }
  }
}

export const syncService = new SyncService();

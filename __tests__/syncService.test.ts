import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import type { KeyValueStorage } from '../src/database/mmkv';
import { MockVisitApi } from '../src/services/mockApi';
import { StorageService } from '../src/services/storageService';
import {
  calculateBackoffDelayMs,
  SyncService,
} from '../src/services/syncService';

function createInMemoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getString: key => map.get(key),
    set: (key, value) => {
      map.set(key, value);
    },
    remove: key => map.delete(key),
  };
}

  describe('SyncService (Offline Queue, Retry, Backoff & NetInfo)', () => {
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it('retains a visit on failed sync and marks it synced after a successful retry without duplicating server records', async () => {
      const backingStore = createInMemoryStorage();
      const storage = new StorageService(backingStore);
      const api = new MockVisitApi({
        failureProbability: 1, // Force initial sync failure
        simulatedDelayMs: 0,
      });

      const sync = new SyncService(storage, api, async () => true, {
        autoRetry: false,
      });

      const visit = storage.createVisit({
        shopName: 'Corner Pharmacy',
        outcome: 'Successful',
        notes: 'Confirmed monthly order',
        photoUri: 'file:///app/files/shop_photos/pharmacy.jpg',
      });

      // First sync fails: visit must stay locally with 'failed' status
      const firstBatch = await sync.syncAllPending();
      expect(firstBatch).toEqual({
        attempted: 1,
        synced: 0,
        failed: 1,
        skippedOffline: false,
        alreadyRunning: false,
      });

      const afterFailure = storage.getVisitById(visit.id);
      expect(afterFailure).toBeDefined();
      expect(afterFailure?.syncStatus).toBe('failed');
      expect(afterFailure?.retryCount).toBe(1);
      expect(afterFailure?.photoUri).toBe(
        'file:///app/files/shop_photos/pharmacy.jpg',
      );
      expect(api.getSyncedRecordCount()).toBe(0);

      // Recover API and retry the failed visit
      api.setFailureProbability(0);
      const retrySucceeded = await sync.retryVisit(visit.id);
      expect(retrySucceeded).toBe(true);

      const afterRetry = storage.getVisitById(visit.id);
      expect(afterRetry?.syncStatus).toBe('synced');
      expect(afterRetry?.lastError).toBeUndefined();
      expect(api.getSyncedRecordCount()).toBe(1);
      expect(api.hasRecord(visit.id)).toBe(true);
      expect(api.getSyncedRecords()[0].photoUri).toBe(
        'file:///app/files/shop_photos/pharmacy.jpg',
      );

      // Calling retry/sync again must remain idempotent on the mock server
      await sync.retryVisit(visit.id);
      await api.syncVisit({
        id: visit.id,
        shopName: visit.shopName,
        outcome: visit.outcome,
        notes: visit.notes,
        photoUri: visit.photoUri,
        createdAt: visit.createdAt,
        syncStatus: 'pending',
      });
      expect(api.getSyncedRecordCount()).toBe(1);
      sync.dispose();
    });

      it('keeps visits pending while offline and syncs automatically when NetInfo connectivity returns', async () => {
        const backingStore = createInMemoryStorage();
        const storage = new StorageService(backingStore);
        const api = new MockVisitApi({
          failureProbability: 0,
          simulatedDelayMs: 0,
        });

        let online = false;
        const listeners: Array<(state: NetInfoState) => void> = [];

        jest.spyOn(NetInfo, 'fetch').mockImplementation(async () => {
          return {
            isConnected: online,
            isInternetReachable: online,
            type: online ? 'wifi' : 'none',
            details: null,
          } as unknown as NetInfoState;
        });

        jest.spyOn(NetInfo, 'addEventListener').mockImplementation(listener => {
          listeners.push(listener);
          return () => {
            const idx = listeners.indexOf(listener);
            if (idx >= 0) {
              listeners.splice(idx, 1);
            }
          };
        });

        const sync = new SyncService(
          storage,
          api,
          async () => online,
          { autoRetry: false },
        );

        const visit = storage.createVisit({
          shopName: 'City Electronics',
          outcome: 'Follow-up Required',
          notes: 'Offline visit entry',
        });

        const stopMonitoring = sync.startNetworkMonitoring();
        await Promise.resolve();

        const offlineResult = await sync.syncAllPending();
        expect(offlineResult.skippedOffline).toBe(true);
        expect(storage.getVisitById(visit.id)?.syncStatus).toBe('pending');
        expect(api.getSyncedRecordCount()).toBe(0);

        // Simulate NetInfo reconnection event
        online = true;
        listeners.forEach(listener =>
          listener({
            isConnected: true,
            isInternetReachable: true,
            type: 'wifi',
            details: null,
          } as unknown as NetInfoState),
        );

        await new Promise<void>(resolve => setTimeout(resolve, 10));

        expect(storage.getVisitById(visit.id)?.syncStatus).toBe('synced');
        expect(api.getSyncedRecordCount()).toBe(1);
        stopMonitoring();
        sync.dispose();
      });

        it('coalesces concurrent sync attempts and blocks simultaneous batch + single retry duplicates', async () => {
          const backingStore = createInMemoryStorage();
          const storage = new StorageService(backingStore);
          const api = new MockVisitApi({
            failureProbability: 0,
            simulatedDelayMs: 25,
          });
          const syncSpy = jest.spyOn(api, 'syncVisit');
          const sync = new SyncService(storage, api, async () => true, {
            autoRetry: false,
          });

            const visit = storage.createVisit({
              shopName: 'Green Grocers',
              outcome: 'Successful',
            });

    const [first, second, singleRetry] = await Promise.all([
              sync.syncAllPending(),
              sync.syncAllPending(),
              sync.retryVisit(visit.id),
            ]);

            expect(first.synced).toBe(1);
          expect(second.alreadyRunning).toBe(true);
          expect(singleRetry).toBe(true);
          expect(syncSpy).toHaveBeenCalledTimes(1);
          expect(api.getSyncedRecordCount()).toBe(1);
          sync.dispose();
        });

        it('handles multiple pending visits reliably and preserves partial progress on disconnect or failure', async () => {
          const backingStore = createInMemoryStorage();
          const storage = new StorageService(backingStore);
          const api = new MockVisitApi({
            failureProbability: 0,
            simulatedDelayMs: 0,
          });

          let online = true;
          let calls = 0;
          jest.spyOn(api, 'syncVisit').mockImplementation(async payload => {
            calls += 1;
            if (calls === 2) {
              // Simulate mid-batch error on 2nd visit, then offline on 3rd check
              online = false;
              throw new Error('Gateway timeout');
            }
            return MockVisitApi.prototype.syncVisit.call(api, payload);
          });

          const sync = new SyncService(storage, api, async () => online, {
            autoRetry: false,
          });

          const v1 = storage.createVisit({
            shopName: 'Shop One',
            outcome: 'Successful',
          });
          const v2 = storage.createVisit({
            shopName: 'Shop Two',
            outcome: 'Shop Closed',
          });
          const v3 = storage.createVisit({
            shopName: 'Shop Three',
            outcome: 'Follow-up Required',
          });

          const result = await sync.syncAllPending();

          expect(result).toEqual({
            attempted: 2,
            synced: 1,
            failed: 1,
            skippedOffline: false,
            alreadyRunning: false,
          });
          expect(storage.getVisitById(v1.id)?.syncStatus).toBe('synced');
          expect(storage.getVisitById(v2.id)?.syncStatus).toBe('failed');
          expect(storage.getVisitById(v3.id)?.syncStatus).toBe('pending');

          // Restore network and API, remaining failed + pending visits both sync
          online = true;
          jest.restoreAllMocks();
          const recoveryResult = await sync.syncAllPending();
          expect(recoveryResult).toEqual({
            attempted: 2,
            synced: 2,
            failed: 0,
            skippedOffline: false,
            alreadyRunning: false,
          });
          expect(storage.getUnsyncedVisits()).toHaveLength(0);
          expect(api.getSyncedRecordCount()).toBe(3);
          sync.dispose();
        });

        it('picks up a new pending visit added while a sync batch is already in flight', async () => {
          const backingStore = createInMemoryStorage();
          const storage = new StorageService(backingStore);
          const api = new MockVisitApi({
            failureProbability: 0,
            simulatedDelayMs: 15,
          });
          const sync = new SyncService(storage, api, async () => true, {
            autoRetry: false,
          });

          const firstVisit = storage.createVisit({
            shopName: 'First Stop',
            outcome: 'Successful',
          });

          const syncPromise = sync.syncAllPending();
          const secondVisit = storage.createVisit({
            shopName: 'Second Stop',
            outcome: 'Successful',
          });
          const concurrentResult = await sync.syncAllPending();
          const batchResult = await syncPromise;

          expect(concurrentResult.alreadyRunning).toBe(true);
          expect(batchResult.synced).toBe(2);
          expect(storage.getVisitById(firstVisit.id)?.syncStatus).toBe('synced');
          expect(storage.getVisitById(secondVisit.id)?.syncStatus).toBe('synced');
          expect(api.getSyncedRecordCount()).toBe(2);
          sync.dispose();
        });

        it('schedules automatic retries with exponential backoff and syncs once the API recovers', async () => {
          jest.useFakeTimers();

          const backingStore = createInMemoryStorage();
          const storage = new StorageService(backingStore);
          const api = new MockVisitApi({
            failureProbability: 1,
            simulatedDelayMs: 0,
          });

          expect(
            calculateBackoffDelayMs(
              1,
              { baseDelayMs: 1000, maxDelayMs: 10000, maxAutoRetries: 3, jitterRatio: 0 },
              0,
            ),
          ).toBe(1000);
          expect(
            calculateBackoffDelayMs(
              3,
              { baseDelayMs: 1000, maxDelayMs: 10000, maxAutoRetries: 3, jitterRatio: 0 },
              0,
            ),
          ).toBe(4000);

          const sync = new SyncService(storage, api, async () => true, {
            autoRetry: true,
            backoff: {
              baseDelayMs: 1000,
              maxDelayMs: 8000,
              maxAutoRetries: 3,
              jitterRatio: 0,
            },
          });

          const visit = storage.createVisit({
            shopName: 'Backoff Mart',
            outcome: 'Successful',
          });

          // Attempt 1 fails -> schedules retry #1 in 1000ms
          await sync.syncAllPending();
          expect(storage.getVisitById(visit.id)?.syncStatus).toBe('failed');
          expect(storage.getVisitById(visit.id)?.retryCount).toBe(1);
          expect(sync.getState().nextRetryAt).not.toBeNull();
          expect(sync.getState().autoRetryAttempt).toBe(1);

          // Attempt 2 also fails -> schedules retry #2 in 2000ms
          await jest.advanceTimersByTimeAsync(1000);
          expect(storage.getVisitById(visit.id)?.retryCount).toBe(2);
          expect(sync.getState().autoRetryAttempt).toBe(2);

          // API recovers before retry #2 fires at 2000ms
          api.setFailureProbability(0);
          await jest.advanceTimersByTimeAsync(2000);

          expect(storage.getVisitById(visit.id)?.syncStatus).toBe('synced');
          expect(sync.getState().nextRetryAt).toBeNull();
          expect(api.getSyncedRecordCount()).toBe(1);
          sync.dispose();
        });
      });

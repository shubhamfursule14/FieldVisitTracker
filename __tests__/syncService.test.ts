import type { KeyValueStorage } from '../src/database/mmkv';
import { MockVisitApi } from '../src/services/mockApi';
import { StorageService } from '../src/services/storageService';
import { SyncService } from '../src/services/syncService';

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

describe('SyncService (Offline Queue, Failure & Retry)', () => {
  it('retains a visit on failed sync and marks it synced after a successful retry without duplicating server records', async () => {
    const backingStore = createInMemoryStorage();
    const storage = new StorageService(backingStore);
    const api = new MockVisitApi({
      failureProbability: 1, // Force initial sync failure
      simulatedDelayMs: 0,
    });

    const sync = new SyncService(storage, api, async () => true);

    const visit = storage.createVisit({
      shopName: 'Corner Pharmacy',
      outcome: 'Successful',
      notes: 'Confirmed monthly order',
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

    // Calling retry/sync again must remain idempotent on the mock server
    await sync.retryVisit(visit.id);
    await api.syncVisit({
      id: visit.id,
      shopName: visit.shopName,
      outcome: visit.outcome,
      notes: visit.notes,
      createdAt: visit.createdAt,
      syncStatus: 'pending',
    });
    expect(api.getSyncedRecordCount()).toBe(1);
  });

  it('keeps visits pending while offline and syncs automatically when connectivity returns', async () => {
    const backingStore = createInMemoryStorage();
    const storage = new StorageService(backingStore);
    const api = new MockVisitApi({
      failureProbability: 0,
      simulatedDelayMs: 0,
    });

    let online = false;
    const sync = new SyncService(storage, api, async () => online);

    const visit = storage.createVisit({
      shopName: 'City Electronics',
      outcome: 'Follow-up Required',
      notes: 'Offline visit entry',
    });

    const offlineResult = await sync.syncAllPending();
    expect(offlineResult.skippedOffline).toBe(true);
    expect(storage.getVisitById(visit.id)?.syncStatus).toBe('pending');
    expect(api.getSyncedRecordCount()).toBe(0);

    // Simulate connectivity restoration
    online = true;
    const onlineResult = await sync.syncAllPending();
    expect(onlineResult).toEqual({
      attempted: 1,
      synced: 1,
      failed: 0,
      skippedOffline: false,
      alreadyRunning: false,
    });
    expect(storage.getVisitById(visit.id)?.syncStatus).toBe('synced');
    expect(api.getSyncedRecordCount()).toBe(1);
  });

  it('coalesces concurrent sync attempts to avoid duplicate network requests', async () => {
    const backingStore = createInMemoryStorage();
    const storage = new StorageService(backingStore);
    const api = new MockVisitApi({
      failureProbability: 0,
      simulatedDelayMs: 25,
    });
    const sync = new SyncService(storage, api, async () => true);

    storage.createVisit({
      shopName: 'Green Grocers',
      outcome: 'Successful',
    });

    const [first, second] = await Promise.all([
      sync.syncAllPending(),
      sync.syncAllPending(),
    ]);

    expect(first.synced).toBe(1);
    expect(second.alreadyRunning).toBe(true);
    expect(api.getSyncedRecordCount()).toBe(1);
  });
});

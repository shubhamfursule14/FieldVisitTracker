import type { KeyValueStorage } from '../src/database/mmkv';
import { StorageService } from '../src/services/storageService';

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

describe('StorageService (Offline-First Persistence)', () => {
  it('saves a newly created visit locally with pending sync status and survives app restart', () => {
    const persistentBackingStore = createInMemoryStorage();
    const serviceBeforeRestart = new StorageService(persistentBackingStore);

    const created = serviceBeforeRestart.createVisit({
      shopName: '  ABC Store  ',
      outcome: 'Successful',
      notes: '  Met shop owner  ',
    });

    expect(created.id).toBeTruthy();
    expect(created.shopName).toBe('ABC Store');
    expect(created.outcome).toBe('Successful');
    expect(created.notes).toBe('Met shop owner');
    expect(created.syncStatus).toBe('pending');
    expect(created.retryCount).toBe(0);
    expect(Number.isNaN(new Date(created.createdAt).getTime())).toBe(false);

    // Simulate closing and reopening the app by constructing a new service
    // instance backed by the same persisted MMKV store.
    const serviceAfterRestart = new StorageService(persistentBackingStore);
    const loadedVisits = serviceAfterRestart.getTodayVisits();

    expect(loadedVisits).toHaveLength(1);
    expect(loadedVisits[0]).toEqual(created);
    expect(serviceAfterRestart.getStats()).toEqual({
      totalToday: 1,
      pendingCount: 1,
      failedCount: 0,
      syncedTodayCount: 0,
    });
  });

  it('rejects empty shop names and detects recent duplicate submissions', () => {
    const storage = createInMemoryStorage();
    const service = new StorageService(storage);

    expect(() =>
      service.createVisit({
        shopName: '   ',
        outcome: 'Shop Closed',
      }),
    ).toThrow('Shop name is required.');

    service.createVisit({
      shopName: 'Sunrise Mart',
      outcome: 'Follow-up Required',
      notes: 'Restock next week',
    });

    expect(
      service.hasRecentDuplicate({
        shopName: 'sunrise mart',
        outcome: 'Follow-up Required',
        notes: 'Restock next week',
      }),
    ).toBe(true);

    expect(
      service.hasRecentDuplicate({
        shopName: 'Sunrise Mart',
        outcome: 'Successful',
        notes: 'Restock next week',
      }),
    ).toBe(false);
  });

  it('filters today visits correctly and retains failed records locally', () => {
    const storage = createInMemoryStorage();
    const service = new StorageService(storage);

    const todayVisit = service.createVisit({
      shopName: 'Metro Grocers',
      outcome: 'No One Available',
    });

    // Inject a visit from yesterday directly into persisted storage
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const raw = JSON.parse(storage.getString('field_visits_v1') ?? '[]');
    raw.push({
      id: 'visit_yesterday',
      shopName: 'Yesterday Shop',
      outcome: 'Successful',
      notes: '',
      createdAt: yesterday,
      syncStatus: 'synced',
      retryCount: 0,
    });
    storage.set('field_visits_v1', JSON.stringify(raw));

    const updated = service.markVisitFailed(todayVisit.id, 'Network timeout');
    expect(updated?.syncStatus).toBe('failed');
    expect(updated?.retryCount).toBe(1);
    expect(updated?.lastError).toBe('Network timeout');

    expect(service.getTodayVisits()).toHaveLength(1);
    expect(service.getAllVisits()).toHaveLength(2);
    expect(service.getVisitById(todayVisit.id)?.syncStatus).toBe('failed');
  });

  it('persists visits with and without shop photo URIs across app restarts', () => {
    const persistentStore = createInMemoryStorage();
    const beforeRestart = new StorageService(persistentStore);

    const withoutPhoto = beforeRestart.createVisit({
      shopName: 'Corner Bakery',
      outcome: 'Successful',
      notes: 'No photo attached',
    });

    const withPhoto = beforeRestart.createVisit({
      shopName: 'Fresh Mart',
      outcome: 'Follow-up Required',
      notes: 'Shop front signage photo',
      photoUri: '  file:///data/user/0/com.fieldvisittracker/files/shop_photos/shop_photo_1.jpg  ',
    });

    expect(withoutPhoto.photoUri).toBeUndefined();
    expect(withPhoto.photoUri).toBe(
      'file:///data/user/0/com.fieldvisittracker/files/shop_photos/shop_photo_1.jpg',
    );

    // Simulate closing and reopening the app backed by the same persisted storage
    const afterRestart = new StorageService(persistentStore);
    const loadedWithoutPhoto = afterRestart.getVisitById(withoutPhoto.id);
    const loadedWithPhoto = afterRestart.getVisitById(withPhoto.id);

    expect(loadedWithoutPhoto?.photoUri).toBeUndefined();
    expect(loadedWithPhoto?.photoUri).toBe(
      'file:///data/user/0/com.fieldvisittracker/files/shop_photos/shop_photo_1.jpg',
    );
    expect(afterRestart.getTodayVisits()).toHaveLength(2);
  });

  it('differentiates recent duplicate checks when photo attachment changes', () => {
    const storage = createInMemoryStorage();
    const service = new StorageService(storage);

    service.createVisit({
      shopName: 'Apex Hardware',
      outcome: 'Successful',
      notes: 'Delivered catalog',
      photoUri: 'file:///photos/a.jpg',
    });

    expect(
      service.hasRecentDuplicate({
        shopName: 'Apex Hardware',
        outcome: 'Successful',
        notes: 'Delivered catalog',
        photoUri: 'file:///photos/a.jpg',
      }),
    ).toBe(true);

    expect(
      service.hasRecentDuplicate({
        shopName: 'Apex Hardware',
        outcome: 'Successful',
        notes: 'Delivered catalog',
        photoUri: 'file:///photos/b.jpg',
      }),
    ).toBe(false);
  });
});

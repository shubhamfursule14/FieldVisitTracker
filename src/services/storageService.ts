import { getAppMMKV, type KeyValueStorage } from '../database/mmkv';
import type {
  CreateVisitInput,
  Visit,
  VisitStats,
} from '../types/Visit';
import { isSameLocalDay } from '../utils/dateUtils';
import { generateVisitId } from '../utils/idUtils';

const VISITS_STORAGE_KEY = 'field_visits_v1';

type StorageListener = () => void;

export class StorageService {
  private readonly storage: KeyValueStorage;
  private readonly listeners = new Set<StorageListener>();

  constructor(storage: KeyValueStorage = getAppMMKV()) {
    this.storage = storage;
  }

  subscribe(listener: StorageListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach(listener => listener());
  }

  private readRawVisits(): Visit[] {
    const raw = this.storage.getString(VISITS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed.filter(isValidVisitRecord);
    } catch {
      return [];
    }
  }

  private writeVisits(visits: Visit[]): void {
    this.storage.set(VISITS_STORAGE_KEY, JSON.stringify(visits));
    this.notify();
  }

  /**
   * Returns all locally persisted visits sorted newest first.
   */
  getAllVisits(): Visit[] {
    return [...this.readRawVisits()].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  /**
   * Returns visits recorded on the given local calendar day (newest first).
   */
  getTodayVisits(referenceDate: Date = new Date()): Visit[] {
    return this.getAllVisits().filter(visit =>
      isSameLocalDay(visit.createdAt, referenceDate),
    );
  }

  /**
   * Returns all visits that have not yet been confirmed by the server
   * (`pending` or `failed`), ordered oldest first for FIFO synchronization.
   */
  getUnsyncedVisits(): Visit[] {
    return [...this.readRawVisits()]
      .reverse()
      .filter(visit => visit.syncStatus !== 'synced')
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );
  }

  getVisitById(id: string): Visit | undefined {
    return this.readRawVisits().find(visit => visit.id === id);
  }

  /**
   * Immediately persists a new visit to local storage with `pending` status.
   */
  createVisit(input: CreateVisitInput): Visit {
    const trimmedShopName = input.shopName.trim();
    if (!trimmedShopName) {
      throw new Error('Shop name is required.');
    }

    const trimmedPhotoUri = input.photoUri?.trim();

    const newVisit: Visit = {
      id: generateVisitId(),
      shopName: trimmedShopName,
      outcome: input.outcome,
      notes: (input.notes ?? '').trim(),
      ...(trimmedPhotoUri ? { photoUri: trimmedPhotoUri } : {}),
      createdAt: new Date().toISOString(),
      syncStatus: 'pending',
      retryCount: 0,
    };

    const existing = this.readRawVisits();
    this.writeVisits([newVisit, ...existing]);
    return newVisit;
  }

  /**
   * Checks whether an identical visit was just logged within `windowMs`
   * to guard against accidental double-taps or duplicate submissions.
   */
  hasRecentDuplicate(
    input: CreateVisitInput,
    windowMs: number = 10_000,
    nowMs: number = Date.now(),
  ): boolean {
    const normalizedName = input.shopName.trim().toLowerCase();
    const normalizedNotes = (input.notes ?? '').trim().toLowerCase();
    const normalizedPhoto = (input.photoUri ?? '').trim();

    return this.readRawVisits().some(visit => {
      const ageMs = nowMs - new Date(visit.createdAt).getTime();
      return (
        ageMs >= 0 &&
        ageMs <= windowMs &&
        visit.shopName.trim().toLowerCase() === normalizedName &&
        visit.outcome === input.outcome &&
        visit.notes.trim().toLowerCase() === normalizedNotes &&
        (visit.photoUri ?? '').trim() === normalizedPhoto
      );
  });
}

markVisitSynced(id: string, syncedAt: string = new Date().toISOString()): Visit | undefined {
  const visits = this.readRawVisits();
  let updatedVisit: Visit | undefined;

  const nextVisits = visits.map(visit => {
    if (visit.id !== id) {
      return visit;
    }
    updatedVisit = {
      ...visit,
      syncStatus: 'synced',
      syncedAt,
      lastError: undefined,
    };
    return updatedVisit;
  });

  if (updatedVisit) {
    this.writeVisits(nextVisits);
  }
  return updatedVisit;
}

markVisitFailed(id: string, errorMessage: string): Visit | undefined {
  const visits = this.readRawVisits();
  let updatedVisit: Visit | undefined;

  const nextVisits = visits.map(visit => {
    if (visit.id !== id) {
      return visit;
    }
    updatedVisit = {
      ...visit,
      syncStatus: 'failed',
      lastError: errorMessage,
      retryCount: visit.retryCount + 1,
    };
    return updatedVisit;
  });

  if (updatedVisit) {
    this.writeVisits(nextVisits);
  }
  return updatedVisit;
}

markVisitPending(id: string): Visit | undefined {
  const visits = this.readRawVisits();
  let updatedVisit: Visit | undefined;

  const nextVisits = visits.map(visit => {
    if (visit.id !== id) {
      return visit;
    }
    updatedVisit = {
      ...visit,
      syncStatus: 'pending',
      lastError: undefined,
    };
    return updatedVisit;
  });

  if (updatedVisit) {
    this.writeVisits(nextVisits);
  }
  return updatedVisit;
}

getStats(referenceDate: Date = new Date()): VisitStats {
  const allVisits = this.readRawVisits();
  const todayVisits = allVisits.filter(visit =>
    isSameLocalDay(visit.createdAt, referenceDate),
  );

  return {
    totalToday: todayVisits.length,
    pendingCount: allVisits.filter(v => v.syncStatus === 'pending').length,
    failedCount: allVisits.filter(v => v.syncStatus === 'failed').length,
    syncedTodayCount: todayVisits.filter(v => v.syncStatus === 'synced')
      .length,
  };
}

clearAll(): void {
  this.storage.remove(VISITS_STORAGE_KEY);
  this.notify();
}
}

function isValidVisitRecord(value: unknown): value is Visit {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.shopName === 'string' &&
    typeof candidate.outcome === 'string' &&
    typeof candidate.notes === 'string' &&
    (candidate.photoUri === undefined ||
      typeof candidate.photoUri === 'string') &&
    typeof candidate.createdAt === 'string' &&
    (candidate.syncStatus === 'pending' ||
      candidate.syncStatus === 'synced' ||
      candidate.syncStatus === 'failed')
  );
}

export const storageService = new StorageService();

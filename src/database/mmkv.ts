import { createMMKV, type MMKV } from 'react-native-mmkv';

/**
 * Minimal synchronous key-value storage abstraction so services can be tested
 * deterministically with either MMKV or an in-memory adapter.
 */
export interface KeyValueStorage {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): boolean;
}

let sharedStorageInstance: MMKV | null = null;

export function getAppMMKV(): KeyValueStorage {
  if (!sharedStorageInstance) {
    sharedStorageInstance = createMMKV({
      id: 'field-visit-tracker-storage',
    });
  }
  return sharedStorageInstance;
}

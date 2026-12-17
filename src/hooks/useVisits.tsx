import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { mockVisitApi } from '../services/mockApi';
import { storageService } from '../services/storageService';
import {
  syncService,
  type SyncStateSnapshot,
} from '../services/syncService';
import type {
  CreateVisitInput,
  SyncBatchResult,
  Visit,
  VisitStats,
} from '../types/Visit';
import { useNetworkStatus } from './useNetworkStatus';

interface VisitsContextValue {
  todayVisits: Visit[];
  stats: VisitStats;
  isOnline: boolean;
  connectionType: string;
  syncState: SyncStateSnapshot;
  failureRate: number;
  setFailureRate: (rate: number) => void;
  logVisit: (input: CreateVisitInput) => {
    visit: Visit;
    willAutoSync: boolean;
  };
  checkDuplicateSubmission: (input: CreateVisitInput) => boolean;
  syncNow: () => Promise<SyncBatchResult>;
  retryVisit: (visitId: string) => Promise<boolean>;
  refresh: () => void;
}

const VisitsContext = createContext<VisitsContextValue | null>(null);

export function VisitsProvider({ children }: { children: React.ReactNode }) {
  const { isOnline, connectionType, isInitialized } = useNetworkStatus();
  const [todayVisits, setTodayVisits] = useState<Visit[]>(() =>
    storageService.getTodayVisits(),
  );
  const [stats, setStats] = useState<VisitStats>(() =>
    storageService.getStats(),
  );
  const [syncState, setSyncState] = useState<SyncStateSnapshot>(() =>
    syncService.getState(),
  );
  const [failureRate, setFailureRateState] = useState<number>(() =>
    mockVisitApi.getFailureProbability(),
  );

  const wasOnlineRef = useRef<boolean>(false);

  const refresh = useCallback(() => {
    setTodayVisits(storageService.getTodayVisits());
    setStats(storageService.getStats());
  }, []);

  useEffect(() => {
    const unsubscribeStorage = storageService.subscribe(refresh);
    const unsubscribeSync = syncService.subscribe(setSyncState);
    return () => {
      unsubscribeStorage();
      unsubscribeSync();
    };
  }, [refresh]);

  // Automatically synchronize when connectivity becomes available or restores
  useEffect(() => {
    if (!isInitialized) {
      return;
    }

    const transitionedOnline = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;

    if (transitionedOnline && storageService.getUnsyncedVisits().length > 0) {
      syncService.syncAllPending().catch(() => {});
    }
  }, [isOnline, isInitialized]);

  // Re-check pending visits whenever the app returns to the foreground
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        refresh();
        if (isOnline && storageService.getUnsyncedVisits().length > 0) {
          syncService.syncAllPending().catch(() => {});
        }
      }
    };

    const subscription = AppState.addEventListener(
      'change',
      handleAppStateChange,
    );
    return () => {
      subscription.remove();
    };
  }, [isOnline, refresh]);

  const setFailureRate = useCallback((rate: number) => {
    mockVisitApi.setFailureProbability(rate);
    setFailureRateState(mockVisitApi.getFailureProbability());
  }, []);

  const checkDuplicateSubmission = useCallback((input: CreateVisitInput) => {
    return storageService.hasRecentDuplicate(input);
  }, []);

  const logVisit = useCallback(
    (input: CreateVisitInput) => {
      // 1. Always persist locally first with status = 'pending'
      const visit = storageService.createVisit(input);

      // 2. If online, trigger background sync without blocking the save action
      if (isOnline) {
        syncService.syncAllPending().catch(() => {});
      }

      return {
        visit,
        willAutoSync: isOnline,
      };
    },
    [isOnline],
  );

  const syncNow = useCallback(async () => {
    return syncService.syncAllPending();
  }, []);

  const retryVisit = useCallback(async (visitId: string) => {
    return syncService.retryVisit(visitId);
  }, []);

  const value = useMemo<VisitsContextValue>(
    () => ({
      todayVisits,
      stats,
      isOnline,
      connectionType,
      syncState,
      failureRate,
      setFailureRate,
      logVisit,
      checkDuplicateSubmission,
      syncNow,
      retryVisit,
      refresh,
    }),
    [
      todayVisits,
      stats,
      isOnline,
      connectionType,
      syncState,
      failureRate,
      setFailureRate,
      logVisit,
      checkDuplicateSubmission,
      syncNow,
      retryVisit,
      refresh,
    ],
  );

  return (
    <VisitsContext.Provider value={value}>{children}</VisitsContext.Provider>
  );
}

export function useVisits(): VisitsContextValue {
  const ctx = useContext(VisitsContext);
  if (!ctx) {
    throw new Error('useVisits must be used within a VisitsProvider');
  }
  return ctx;
}

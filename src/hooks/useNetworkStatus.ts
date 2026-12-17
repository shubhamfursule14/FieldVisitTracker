import { useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { parseNetInfoOnline } from '../services/syncService';

export interface NetworkStatus {
  isOnline: boolean;
  connectionType: string;
  isInitialized: boolean;
}

export function useNetworkStatus(): NetworkStatus {
  const [status, setStatus] = useState<NetworkStatus>({
    isOnline: true,
    connectionType: 'unknown',
    isInitialized: false,
  });

  useEffect(() => {
    let isMounted = true;

    NetInfo.fetch()
      .then(state => {
        if (!isMounted) {
          return;
        }
        setStatus({
          isOnline: parseNetInfoOnline(state),
          connectionType: state.type,
          isInitialized: true,
        });
      })
      .catch(() => {
        if (!isMounted) {
          return;
        }
        setStatus(prev => ({
          ...prev,
          isOnline: false,
          isInitialized: true,
        }));
      });

    const unsubscribe = NetInfo.addEventListener(state => {
      if (!isMounted) {
        return;
      }
      setStatus({
        isOnline: parseNetInfoOnline(state),
        connectionType: state.type,
        isInitialized: true,
      });
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  return status;
}

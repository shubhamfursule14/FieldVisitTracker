import { useEffect, useState } from 'react';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

export interface NetworkStatus {
  isOnline: boolean;
  connectionType: string;
  isInitialized: boolean;
}

function parseOnlineState(state: NetInfoState): boolean {
  return Boolean(state.isConnected) && state.isInternetReachable !== false;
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
          isOnline: parseOnlineState(state),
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
        isOnline: parseOnlineState(state),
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

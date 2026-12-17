import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/colors';
import type { SyncStatus } from '../types/Visit';

interface StatusBadgeProps {
  status: SyncStatus;
  isSyncing?: boolean;
}

const STATUS_CONFIG: Record<
  SyncStatus,
  { label: string; bg: string; text: string; dot: string; border: string }
> = {
  synced: {
    label: 'Synced',
    bg: COLORS.syncedBg,
    text: COLORS.syncedText,
    dot: '#16A34A',
    border: COLORS.syncedBorder,
  },
  pending: {
    label: 'Pending',
    bg: COLORS.pendingBg,
    text: COLORS.pendingText,
    dot: '#D97706',
    border: COLORS.pendingBorder,
  },
  failed: {
    label: 'Failed',
    bg: COLORS.failedBg,
    text: COLORS.failedText,
    dot: '#DC2626',
    border: COLORS.failedBorder,
  },
};

export function StatusBadge({ status, isSyncing = false }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: config.bg, borderColor: config.border },
      ]}
      accessibilityLabel={`Sync status: ${isSyncing ? 'Syncing' : config.label}`}>
      {isSyncing ? (
        <ActivityIndicator
          size="small"
          color={config.text}
          style={styles.spinner}
        />
      ) : (
        <View style={[styles.dot, { backgroundColor: config.dot }]} />
      )}
      <Text style={[styles.label, { color: config.text }]}>
        {isSyncing ? 'Syncing...' : config.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 6,
  },
  spinner: {
    marginRight: 5,
    transform: [{ scale: 0.7 }],
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
});

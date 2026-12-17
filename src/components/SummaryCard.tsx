import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS } from '../theme/colors';
import type { VisitStats } from '../types/Visit';
import { formatTodayHeaderDate } from '../utils/dateUtils';

interface SummaryCardProps {
  stats: VisitStats;
  isOnline: boolean;
  isSyncing: boolean;
  syncProgress?: { current: number; total: number } | null;
  nextRetryAt?: string | null;
  autoRetryAttempt?: number;
  lastSyncError: string | null;
  failureRate: number;
  onSyncNow: () => void;
  onChangeFailureRate: (rate: number) => void;
}

const FAILURE_PRESETS = [
  { label: '0%', value: 0 },
  { label: '20%', value: 0.2 },
  { label: '50%', value: 0.5 },
  { label: '100%', value: 1 },
];

export function SummaryCard({
  stats,
  isOnline,
  isSyncing,
  syncProgress = null,
  nextRetryAt = null,
  autoRetryAttempt = 0,
  lastSyncError,
  failureRate,
  onSyncNow,
  onChangeFailureRate,
}: SummaryCardProps) {
  const [showSimulator, setShowSimulator] = useState(false);
  const [retrySecondsLeft, setRetrySecondsLeft] = useState<number | null>(null);
  const unsyncedCount = stats.pendingCount + stats.failedCount;

  useEffect(() => {
    if (!nextRetryAt || isSyncing || !isOnline) {
      setRetrySecondsLeft(null);
      return;
    }

    const updateRemaining = () => {
      const diffMs = new Date(nextRetryAt).getTime() - Date.now();
      setRetrySecondsLeft(diffMs > 0 ? Math.ceil(diffMs / 1000) : 0);
    };

    updateRemaining();
    const interval = setInterval(updateRemaining, 1000);
    return () => clearInterval(interval);
  }, [nextRetryAt, isSyncing, isOnline]);

  const syncButtonLabel = isSyncing
    ? syncProgress && syncProgress.total > 0
      ? `Syncing ${syncProgress.current}/${syncProgress.total}...`
      : 'Synchronizing...'
    : unsyncedCount > 0
      ? `Sync Now (${unsyncedCount})`
      : 'Sync Now';

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.dateText}>{formatTodayHeaderDate()}</Text>
          <Text style={styles.subtitle}>Field Agent Summary</Text>
        </View>
        <View
          style={[
            styles.networkPill,
            isOnline ? styles.onlinePill : styles.offlinePill,
          ]}>
          <View
            style={[
              styles.networkDot,
              isOnline ? styles.networkDotOnline : styles.networkDotOffline,
            ]}
          />
          <Text
            style={[
              styles.networkText,
              { color: isOnline ? COLORS.onlineText : COLORS.offlineText },
            ]}>
            {isOnline ? 'Online' : 'Offline Mode'}
          </Text>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metricBox}>
          <Text style={styles.metricValue}>{stats.totalToday}</Text>
          <Text style={styles.metricLabel}>Visits Today</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.metricBox}>
          <Text
            style={[
              styles.metricValue,
              stats.pendingCount > 0 && { color: COLORS.pendingText },
            ]}>
            {stats.pendingCount}
          </Text>
          <Text style={styles.metricLabel}>Pending Sync</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.metricBox}>
          <Text
            style={[
              styles.metricValue,
              stats.failedCount > 0 && { color: COLORS.failedText },
            ]}>
            {stats.failedCount}
          </Text>
          <Text style={styles.metricLabel}>Failed</Text>
        </View>
      </View>

      {lastSyncError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{lastSyncError}</Text>
          {retrySecondsLeft !== null && retrySecondsLeft > 0 ? (
            <Text style={styles.retryScheduleText}>
              {`Auto-retry #${autoRetryAttempt} in ${retrySecondsLeft}s`}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        <Pressable
          onPress={onSyncNow}
          disabled={isSyncing}
          style={({ pressed }) => [
            styles.syncButton,
            pressed && !isSyncing && styles.syncButtonPressed,
            isSyncing && styles.syncButtonDisabled,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Sync Now">
          {isSyncing ? (
            <ActivityIndicator size="small" color={COLORS.textInverse} />
          ) : null}
          <Text style={styles.syncButtonText}>{syncButtonLabel}</Text>
        </Pressable>

        <Pressable
          onPress={() => setShowSimulator(prev => !prev)}
          style={styles.simToggleButton}
          accessibilityRole="button"
          accessibilityLabel="Toggle Mock API failure simulator">
          <Text style={styles.simToggleText}>
            {`Mock Fail: ${Math.round(failureRate * 100)}%`}
          </Text>
        </Pressable>
      </View>

      {showSimulator ? (
        <View style={styles.simulatorPanel}>
          <Text style={styles.simulatorTitle}>
            Mock API Failure Probability (for testing retry)
          </Text>
          <View style={styles.presetRow}>
            {FAILURE_PRESETS.map(preset => {
              const selected = Math.abs(failureRate - preset.value) < 0.01;
              return (
                <Pressable
                  key={preset.label}
                  onPress={() => onChangeFailureRate(preset.value)}
                  style={[
                    styles.presetChip,
                    selected && styles.presetChipSelected,
                  ]}>
                  <Text
                    style={[
                      styles.presetChipText,
                      selected && styles.presetChipTextSelected,
                    ]}>
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  dateText: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  networkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  onlinePill: {
    backgroundColor: COLORS.onlineBg,
  },
  offlinePill: {
    backgroundColor: COLORS.offlineBg,
  },
  networkDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  networkDotOnline: {
    backgroundColor: '#16A34A',
  },
  networkDotOffline: {
    backgroundColor: '#EA580C',
  },
  networkText: {
    fontSize: 12,
    fontWeight: '700',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 12,
    paddingVertical: 12,
    marginBottom: 14,
  },
  metricBox: {
    flex: 1,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  metricLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  divider: {
    width: 1,
    height: 30,
    backgroundColor: COLORS.border,
  },
  errorBanner: {
    backgroundColor: COLORS.offlineBg,
    borderColor: COLORS.offlineBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  errorBannerText: {
    fontSize: 12,
    color: COLORS.offlineText,
    fontWeight: '500',
  },
  retryScheduleText: {
    fontSize: 11,
    color: COLORS.pendingText,
    fontWeight: '700',
    marginTop: 3,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  syncButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  syncButtonPressed: {
    backgroundColor: COLORS.primaryPressed,
  },
  syncButtonDisabled: {
    opacity: 0.75,
  },
  syncButtonText: {
    color: COLORS.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
  simToggleButton: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceMuted,
  },
  simToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  simulatorPanel: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  simulatorTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  presetChipSelected: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  presetChipTextSelected: {
    color: COLORS.primary,
  },
});

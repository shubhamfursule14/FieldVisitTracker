import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { EmptyState } from '../components/EmptyState';
import { SummaryCard } from '../components/SummaryCard';
import { VisitCard } from '../components/VisitCard';
import { useVisits } from '../hooks/useVisits';
import type { RootStackParamList } from '../navigation/types';
import { COLORS } from '../theme/colors';
import type { Visit } from '../types/Visit';

type Props = NativeStackScreenProps<RootStackParamList, 'TodayVisits'>;

export function TodayVisitsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const {
    todayVisits,
    stats,
    isOnline,
    syncState,
    failureRate,
    setFailureRate,
    syncNow,
    retryVisit,
    refresh,
  } = useVisits();

  const [refreshing, setRefreshing] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const navigateToLogVisit = useCallback(() => {
    navigation.navigate('LogVisit');
  }, [navigation]);

  const handleSyncNow = useCallback(async () => {
    setFeedbackMessage(null);
    const result = await syncNow();

    if (result.alreadyRunning) {
      return;
    }
    if (result.skippedOffline) {
      setFeedbackMessage('Offline: visits remain safely stored locally.');
      return;
    }
    if (result.attempted === 0) {
      setFeedbackMessage('All visits are already synced.');
      return;
    }
    if (result.failed === 0) {
      setFeedbackMessage(
        `Synced ${result.synced} ${result.synced === 1 ? 'visit' : 'visits'}.`,
      );
      return;
    }
    setFeedbackMessage(
      `Synced ${result.synced}, failed ${result.failed}. Tap Retry on failed cards.`,
    );
  }, [syncNow]);

  const handleRetryVisit = useCallback(
    async (visitId: string) => {
      setFeedbackMessage(null);
      const ok = await retryVisit(visitId);
      setFeedbackMessage(
        ok
          ? 'Visit synced successfully.'
          : 'Retry failed. Visit remains saved locally.',
      );
    },
    [retryVisit],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    refresh();
    await syncNow();
    setRefreshing(false);
  }, [refresh, syncNow]);

  const renderVisitItem = useCallback(
    ({ item }: { item: Visit }) => (
      <VisitCard
        visit={item}
        isSyncingThisVisit={
          syncState.isSyncing && syncState.syncingVisitId === item.id
        }
        onRetry={handleRetryVisit}
      />
    ),
    [handleRetryVisit, syncState.isSyncing, syncState.syncingVisitId],
  );

  const keyExtractor = useCallback((item: Visit) => item.id, []);

  return (
    <View style={styles.container}>
      <FlatList
        data={todayVisits}
        keyExtractor={keyExtractor}
        renderItem={renderVisitItem}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 84 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={COLORS.primary}
          />
        }
        ListHeaderComponent={
          <View>
            <SummaryCard
              stats={stats}
              isOnline={isOnline}
              isSyncing={syncState.isSyncing}
              lastSyncError={syncState.lastSyncError}
              failureRate={failureRate}
              onSyncNow={handleSyncNow}
              onChangeFailureRate={setFailureRate}
            />
            {feedbackMessage ? (
              <View style={styles.feedbackBanner}>
                <Text style={styles.feedbackText}>{feedbackMessage}</Text>
              </View>
            ) : null}
            {todayVisits.length > 0 ? (
              <Text style={styles.sectionTitle}>
                Recorded Today ({todayVisits.length})
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={<EmptyState onLogVisit={navigateToLogVisit} />}
        showsVerticalScrollIndicator={false}
      />

      {todayVisits.length > 0 ? (
        <View
          style={[
            styles.bottomBar,
            { paddingBottom: Math.max(insets.bottom, 14) },
          ]}>
          <Pressable
            onPress={navigateToLogVisit}
            style={({ pressed }) => [
              styles.logButton,
              pressed && styles.logButtonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Log a Visit">
            <Text style={styles.logButtonText}>+ Log a Visit</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  feedbackBanner: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primaryBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  logButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logButtonPressed: {
    backgroundColor: COLORS.primaryPressed,
  },
  logButtonText: {
    color: COLORS.textInverse,
    fontSize: 15,
    fontWeight: '700',
  },
});

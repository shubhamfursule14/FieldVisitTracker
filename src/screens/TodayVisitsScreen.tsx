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

type FeedbackTone = 'success' | 'info' | 'warning' | 'error';

interface FeedbackState {
  message: string;
  tone: FeedbackTone;
}

const FEEDBACK_STYLES: Record<
  FeedbackTone,
  { bg: string; border: string; text: string }
> = {
  success: {
    bg: COLORS.syncedBg,
    border: COLORS.syncedBorder,
    text: COLORS.syncedText,
  },
  info: {
    bg: COLORS.primarySoft,
    border: COLORS.primaryBorder,
    text: COLORS.primary,
  },
  warning: {
    bg: COLORS.offlineBg,
    border: COLORS.offlineBorder,
    text: COLORS.offlineText,
  },
  error: {
    bg: COLORS.failedBg,
    border: COLORS.failedBorder,
    text: COLORS.failedText,
  },
};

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
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const navigateToLogVisit = useCallback(() => {
    navigation.navigate('LogVisit');
  }, [navigation]);

  const handleSyncNow = useCallback(async () => {
    setFeedback(null);
    const result = await syncNow();

    if (result.alreadyRunning) {
      return;
    }
    if (result.skippedOffline) {
      setFeedback({
        message: 'Offline: visits remain safely stored locally.',
        tone: 'warning',
      });
      return;
    }
    if (result.attempted === 0) {
      setFeedback({
        message: 'All visits are already synced.',
        tone: 'info',
      });
      return;
    }
    if (result.failed === 0) {
      setFeedback({
        message: `Synced ${result.synced} ${result.synced === 1 ? 'visit' : 'visits'}.`,
        tone: 'success',
      });
      return;
    }
    setFeedback({
      message: `Synced ${result.synced}, failed ${result.failed}. Retrying with backoff or tap Retry.`,
      tone: 'error',
    });
  }, [syncNow]);

  const handleRetryVisit = useCallback(
    async (visitId: string) => {
      setFeedback(null);
      const ok = await retryVisit(visitId);
      setFeedback(
        ok
          ? { message: 'Visit synced successfully.', tone: 'success' }
          : {
              message: 'Retry failed. Visit remains saved locally.',
              tone: 'error',
            },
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
              syncProgress={syncState.syncProgress}
              nextRetryAt={syncState.nextRetryAt}
              autoRetryAttempt={syncState.autoRetryAttempt}
              lastSyncError={syncState.lastSyncError}
              failureRate={failureRate}
              onSyncNow={handleSyncNow}
              onChangeFailureRate={setFailureRate}
            />
            {feedback ? (
              <View
                style={[
                  styles.feedbackBanner,
                  {
                    backgroundColor: FEEDBACK_STYLES[feedback.tone].bg,
                    borderColor: FEEDBACK_STYLES[feedback.tone].border,
                  },
                ]}>
                <Text
                  style={[
                    styles.feedbackText,
                    { color: FEEDBACK_STYLES[feedback.tone].text },
                  ]}>
                  {feedback.message}
                </Text>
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

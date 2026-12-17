import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS } from '../theme/colors';
import type { Visit } from '../types/Visit';
import { formatVisitDateTime } from '../utils/dateUtils';
import { OutcomeBadge } from './OutcomeBadge';
import { StatusBadge } from './StatusBadge';

interface VisitCardProps {
  visit: Visit;
  isSyncingThisVisit: boolean;
  onRetry: (visitId: string) => void;
}

export function VisitCard({
  visit,
  isSyncingThisVisit,
  onRetry,
}: VisitCardProps) {
  const isFailed = visit.syncStatus === 'failed';
  const [photoLoadError, setPhotoLoadError] = useState(false);

  useEffect(() => {
    setPhotoLoadError(false);
  }, [visit.photoUri]);

  const errorSummary =
    visit.lastError ?? 'Synchronization failed. Saved locally.';
  const errorWithAttempts =
    visit.retryCount > 1
      ? `${errorSummary} (Attempt ${visit.retryCount})`
      : errorSummary;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.shopName} numberOfLines={2}>
          {visit.shopName}
        </Text>
        <StatusBadge status={visit.syncStatus} isSyncing={isSyncingThisVisit} />
      </View>

      <View style={styles.metaRow}>
        <OutcomeBadge outcome={visit.outcome} />
        <Text style={styles.timestamp}>
          {formatVisitDateTime(visit.createdAt)}
        </Text>
      </View>

      {visit.notes.length > 0 ? (
        <Text style={styles.notes}>{visit.notes}</Text>
      ) : (
        <Text style={styles.emptyNotes}>No visit notes added.</Text>
      )}

      {visit.photoUri ? (
        <View style={styles.photoContainer}>
          {photoLoadError ? (
            <View style={styles.photoFallback}>
              <Text style={styles.photoFallbackText}>
                Shop photo unavailable on device
              </Text>
            </View>
          ) : (
            <Image
              source={{ uri: visit.photoUri }}
              style={styles.shopPhoto}
              resizeMode="cover"
              onError={() => setPhotoLoadError(true)}
              accessibilityLabel={`Shop front photo for ${visit.shopName}`}
            />
          )}
        </View>
      ) : null}

      {isFailed ? (
        <View style={styles.failedFooter}>
          <Text style={styles.errorText} numberOfLines={2}>
            {errorWithAttempts}
          </Text>
          <Pressable
            onPress={() => onRetry(visit.id)}
            disabled={isSyncingThisVisit}
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.retryButtonPressed,
              isSyncingThisVisit && styles.retryButtonDisabled,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Retry sync for ${visit.shopName}`}>
            {isSyncingThisVisit ? (
              <ActivityIndicator size="small" color={COLORS.failedText} />
            ) : null}
            <Text style={styles.retryButtonText}>
              {isSyncingThisVisit ? 'Retrying...' : 'Retry'}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 10,
  },
  shopName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 22,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  timestamp: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  notes: {
    fontSize: 14,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  emptyNotes: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  photoContainer: {
    marginTop: 10,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  shopPhoto: {
    width: '100%',
    height: 152,
    backgroundColor: COLORS.surfaceMuted,
  },
  photoFallback: {
    paddingVertical: 14,
    paddingHorizontal: 12,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
  },
  photoFallbackText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  failedFooter: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.failedBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.failedText,
    fontWeight: '500',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.failedBg,
    borderWidth: 1,
    borderColor: COLORS.failedBorder,
  },
  retryButtonPressed: {
    opacity: 0.8,
  },
  retryButtonDisabled: {
    opacity: 0.6,
  },
  retryButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.failedText,
  },
});

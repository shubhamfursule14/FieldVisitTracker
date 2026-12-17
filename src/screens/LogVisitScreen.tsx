import React, { useCallback, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ShopPhotoPicker } from '../components/ShopPhotoPicker';
import { useVisits } from '../hooks/useVisits';
import type { RootStackParamList } from '../navigation/types';
import { photoService, type PhotoSelectionResult } from '../services/photoService';
import { COLORS } from '../theme/colors';
import { VISIT_OUTCOMES, type VisitOutcome } from '../types/Visit';

type Props = NativeStackScreenProps<RootStackParamList, 'LogVisit'>;

export function LogVisitScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { isOnline, logVisit, checkDuplicateSubmission } = useVisits();

  const [shopName, setShopName] = useState('');
  const [outcome, setOutcome] = useState<VisitOutcome>('Successful');
  const [notes, setNotes] = useState('');
  const [photoUri, setPhotoUri] = useState<string | undefined>(undefined);
  const [isPickingPhoto, setIsPickingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [canOpenPhotoSettings, setCanOpenPhotoSettings] = useState(false);
  const [shopError, setShopError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingLockRef = useRef(false);

  const handleShopNameChange = useCallback((value: string) => {
    setShopName(value);
    if (value.trim().length > 0) {
      setShopError(null);
    }
    setFormError(null);
    setSuccessMessage(null);
  }, []);

  const handleOutcomeSelect = useCallback((selected: VisitOutcome) => {
    setOutcome(selected);
    setFormError(null);
    setSuccessMessage(null);
  }, []);

  const handleNotesChange = useCallback((value: string) => {
    setNotes(value);
    setFormError(null);
    setSuccessMessage(null);
  }, []);

  const pickPhotoFromSource = useCallback(
    async (source: 'camera' | 'gallery') => {
      if (isPickingPhoto || isSubmitting) {
        return;
      }

      setIsPickingPhoto(true);
      setPhotoError(null);
      setCanOpenPhotoSettings(false);
      setFormError(null);
      setSuccessMessage(null);

      try {
        const result: PhotoSelectionResult =
          source === 'camera'
            ? await photoService.captureShopPhoto()
            : await photoService.selectShopPhotoFromGallery();

        if (result.status === 'success') {
          const previousUri = photoUri;
          setPhotoUri(result.uri);
          if (previousUri && previousUri !== result.uri) {
            photoService.removePersistedPhoto(previousUri).catch(() => {});
          }
        } else if (result.status === 'permission_denied') {
          setPhotoError(result.message);
          setCanOpenPhotoSettings(result.canOpenSettings);
        } else if (result.status === 'error') {
          setPhotoError(result.message);
        }
      } finally {
        setIsPickingPhoto(false);
      }
    },
    [isPickingPhoto, isSubmitting, photoUri],
  );

  const handleTakePhoto = useCallback(() => {
    pickPhotoFromSource('camera');
  }, [pickPhotoFromSource]);

  const handleChooseFromGallery = useCallback(() => {
    pickPhotoFromSource('gallery');
  }, [pickPhotoFromSource]);

  const handleRemovePhoto = useCallback(() => {
    const previousUri = photoUri;
    setPhotoUri(undefined);
    setPhotoError(null);
    setCanOpenPhotoSettings(false);
    if (previousUri) {
      photoService.removePersistedPhoto(previousUri).catch(() => {});
    }
  }, [photoUri]);

  const handleOpenSettings = useCallback(() => {
    photoService.openAppSettings();
  }, []);

  const handleSave = useCallback(() => {
    if (submittingLockRef.current) {
      return;
    }

    const trimmedShopName = shopName.trim();
    if (!trimmedShopName) {
      setShopError('Shop name is required.');
      setSuccessMessage(null);
      return;
    }

    const input = {
      shopName: trimmedShopName,
      outcome,
      notes: notes.trim(),
      ...(photoUri ? { photoUri } : {}),
    };

    if (checkDuplicateSubmission(input)) {
      setFormError(
        'This identical visit was just logged. Update details before saving again.',
      );
      setSuccessMessage(null);
      return;
    }

    submittingLockRef.current = true;
    setIsSubmitting(true);
    setShopError(null);
    setFormError(null);

    try {
      const { visit, willAutoSync } = logVisit(input);
      setShopName('');
      setOutcome('Successful');
      setNotes('');
      setPhotoUri(undefined);
      setPhotoError(null);
      setCanOpenPhotoSettings(false);
      setSuccessMessage(
        willAutoSync
          ? `Saved "${visit.shopName}" locally (Pending). Syncing in background...`
          : `Saved "${visit.shopName}" offline. It will sync automatically when connected.`,
      );
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Unable to save visit.',
      );
    } finally {
      submittingLockRef.current = false;
      setIsSubmitting(false);
    }
  }, [checkDuplicateSubmission, logVisit, notes, outcome, photoUri, shopName]);

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 16 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View
          style={[
            styles.connectivityNote,
            isOnline ? styles.onlineNote : styles.offlineNote,
          ]}>
          <Text
            style={[
              styles.connectivityNoteText,
              { color: isOnline ? COLORS.syncedText : COLORS.offlineText },
            ]}>
            {isOnline
              ? 'Online: visit saves locally first and syncs automatically.'
              : 'Offline: visit saves locally and queues for automatic sync.'}
          </Text>
        </View>

        {successMessage ? (
          <View style={styles.successBanner}>
            <Text style={styles.successTitle}>Visit Recorded</Text>
            <Text style={styles.successText}>{successMessage}</Text>
            <Pressable
              onPress={() => navigation.goBack()}
              style={styles.viewVisitsLink}
              accessibilityRole="button"
              accessibilityLabel="Back to Today's Visits">
              <Text style={styles.viewVisitsLinkText}>
                View Today's Visits →
              </Text>
            </Pressable>
          </View>
        ) : null}

        {formError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{formError}</Text>
          </View>
        ) : null}

        <View style={styles.formCard}>
          <Text style={styles.label}>
            Shop Name <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            value={shopName}
            onChangeText={handleShopNameChange}
            placeholder="e.g., ABC General Store"
            placeholderTextColor={COLORS.textMuted}
            style={[styles.input, shopError && styles.inputError]}
            autoCapitalize="words"
            returnKeyType="next"
            maxLength={120}
            editable={!isSubmitting}
            accessibilityLabel="Shop Name"
          />
          {shopError ? <Text style={styles.fieldError}>{shopError}</Text> : null}

          <Text style={[styles.label, styles.sectionSpacing]}>
            Visit Outcome <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.outcomeGrid}>
            {VISIT_OUTCOMES.map(option => {
              const selected = outcome === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => handleOutcomeSelect(option)}
                  disabled={isSubmitting}
                  style={[
                    styles.outcomeOption,
                    selected && styles.outcomeOptionSelected,
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}>
                  <View
                    style={[
                      styles.radioOuter,
                      selected && styles.radioOuterSelected,
                    ]}>
                    {selected ? <View style={styles.radioInner} /> : null}
                  </View>
                  <Text
                    style={[
                      styles.outcomeLabel,
                      selected && styles.outcomeLabelSelected,
                    ]}>
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, styles.sectionSpacing]}>
            Notes <Text style={styles.optional}>(optional)</Text>
          </Text>
          <TextInput
            value={notes}
            onChangeText={handleNotesChange}
            placeholder="Add shopkeeper feedback, order notes, or follow-up details..."
            placeholderTextColor={COLORS.textMuted}
            style={[styles.input, styles.textArea]}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            maxLength={500}
            editable={!isSubmitting}
            accessibilityLabel="Visit Notes"
          />

          <Text style={[styles.label, styles.sectionSpacing]}>
            Shop Front Photo <Text style={styles.optional}>(optional)</Text>
          </Text>
          <ShopPhotoPicker
            photoUri={photoUri}
            disabled={isSubmitting}
            isLoading={isPickingPhoto}
            errorMessage={photoError}
            canOpenSettings={canOpenPhotoSettings}
            onTakePhoto={handleTakePhoto}
            onChooseFromGallery={handleChooseFromGallery}
            onRemovePhoto={handleRemovePhoto}
            onOpenSettings={handleOpenSettings}
          />
        </View>

        <Pressable
          onPress={handleSave}
          disabled={isSubmitting}
          style={({ pressed }) => [
            styles.saveButton,
            pressed && !isSubmitting && styles.saveButtonPressed,
            isSubmitting && styles.saveButtonDisabled,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Save Visit">
          <Text style={styles.saveButtonText}>
            {isSubmitting ? 'Saving Locally...' : 'Save Visit'}
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
  },
  connectivityNote: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    borderWidth: 1,
  },
  onlineNote: {
    backgroundColor: COLORS.syncedBg,
    borderColor: COLORS.syncedBorder,
  },
  offlineNote: {
    backgroundColor: COLORS.offlineBg,
    borderColor: COLORS.offlineBorder,
  },
  connectivityNoteText: {
    fontSize: 13,
    fontWeight: '600',
  },
  successBanner: {
    backgroundColor: COLORS.syncedBg,
    borderColor: COLORS.syncedBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  successTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.syncedText,
    marginBottom: 3,
  },
  successText: {
    fontSize: 13,
    color: COLORS.syncedText,
    lineHeight: 19,
  },
  viewVisitsLink: {
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  viewVisitsLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  errorBanner: {
    backgroundColor: COLORS.failedBg,
    borderColor: COLORS.failedBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorBannerText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.failedText,
  },
  formCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  required: {
    color: COLORS.failedText,
  },
  optional: {
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  sectionSpacing: {
    marginTop: 18,
  },
  input: {
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  inputError: {
    borderColor: COLORS.failedText,
    backgroundColor: '#FEF2F2',
  },
  fieldError: {
    fontSize: 12,
    color: COLORS.failedText,
    fontWeight: '600',
    marginTop: 6,
  },
  outcomeGrid: {
    gap: 10,
  },
  outcomeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceMuted,
  },
  outcomeOptionSelected: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: COLORS.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  radioOuterSelected: {
    borderColor: COLORS.primary,
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.primary,
  },
  outcomeLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  outcomeLabelSelected: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  textArea: {
    minHeight: 104,
    paddingTop: 12,
  },
  saveButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonPressed: {
    backgroundColor: COLORS.primaryPressed,
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonText: {
    color: COLORS.textInverse,
    fontSize: 16,
    fontWeight: '700',
  },
});

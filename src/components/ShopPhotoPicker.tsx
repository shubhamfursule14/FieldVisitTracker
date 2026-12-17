import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS } from '../theme/colors';

interface ShopPhotoPickerProps {
  photoUri?: string;
  disabled?: boolean;
  isLoading?: boolean;
  errorMessage?: string | null;
  canOpenSettings?: boolean;
  onTakePhoto: () => void;
  onChooseFromGallery: () => void;
  onRemovePhoto: () => void;
  onOpenSettings?: () => void;
}

export function ShopPhotoPicker({
  photoUri,
  disabled = false,
  isLoading = false,
  errorMessage = null,
  canOpenSettings = false,
  onTakePhoto,
  onChooseFromGallery,
  onRemovePhoto,
  onOpenSettings,
}: ShopPhotoPickerProps) {
  const isBusy = disabled || isLoading;

  return (
    <View style={styles.container}>
      {photoUri ? (
        <View style={styles.previewWrapper}>
          <Image
            source={{ uri: photoUri }}
            style={styles.previewImage}
            resizeMode="cover"
            accessibilityLabel="Selected shop front photo preview"
          />
          <View style={styles.previewMetaRow}>
            <Text style={styles.previewCaption}>
              Shop front photo ready to save locally
            </Text>
          </View>
          <View style={styles.previewActionsRow}>
            <Pressable
              onPress={onTakePhoto}
              disabled={isBusy}
              style={({ pressed }) => [
                styles.secondaryActionButton,
                pressed && !isBusy && styles.buttonPressed,
                isBusy && styles.buttonDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Retake Shop Photo">
              <Text style={styles.secondaryActionText}>Retake</Text>
            </Pressable>

            <Pressable
              onPress={onChooseFromGallery}
              disabled={isBusy}
              style={({ pressed }) => [
                styles.secondaryActionButton,
                pressed && !isBusy && styles.buttonPressed,
                isBusy && styles.buttonDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Change Photo from Gallery">
              <Text style={styles.secondaryActionText}>Gallery</Text>
            </Pressable>

            <Pressable
              onPress={onRemovePhoto}
              disabled={isBusy}
              style={({ pressed }) => [
                styles.removeButton,
                pressed && !isBusy && styles.buttonPressed,
                isBusy && styles.buttonDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Remove Selected Photo">
              <Text style={styles.removeButtonText}>Remove</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.pickerRow}>
          <Pressable
            onPress={onTakePhoto}
            disabled={isBusy}
            style={({ pressed }) => [
              styles.pickerButton,
              pressed && !isBusy && styles.buttonPressed,
              isBusy && styles.buttonDisabled,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Take Shop Photo">
            {isLoading ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Text style={styles.pickerButtonText}>Take Photo</Text>
            )}
          </Pressable>

          <Pressable
            onPress={onChooseFromGallery}
            disabled={isBusy}
            style={({ pressed }) => [
              styles.pickerButton,
              pressed && !isBusy && styles.buttonPressed,
              isBusy && styles.buttonDisabled,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Choose Photo from Gallery">
            <Text style={styles.pickerButtonText}>Choose from Gallery</Text>
          </Pressable>
        </View>
      )}

      {errorMessage ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
          {canOpenSettings && onOpenSettings ? (
            <Pressable
              onPress={onOpenSettings}
              style={styles.settingsLink}
              accessibilityRole="button"
              accessibilityLabel="Open App Settings">
              <Text style={styles.settingsLinkText}>Open Settings</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pickerButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primarySoft,
  },
  pickerButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    textAlign: 'center',
  },
  previewWrapper: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceMuted,
    padding: 10,
    gap: 10,
  },
  previewImage: {
    width: '100%',
    height: 176,
    borderRadius: 8,
    backgroundColor: COLORS.border,
  },
  previewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewCaption: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.syncedText,
  },
  previewActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryActionButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  removeButton: {
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.failedBorder,
    backgroundColor: COLORS.failedBg,
  },
  removeButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.failedText,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  errorBox: {
    backgroundColor: COLORS.failedBg,
    borderColor: COLORS.failedBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.failedText,
    lineHeight: 17,
  },
  settingsLink: {
    alignSelf: 'flex-start',
  },
  settingsLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
    textDecorationLine: 'underline',
  },
});


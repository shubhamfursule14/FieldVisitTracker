import {
  PhotoService,
  type ImagePickerAdapter,
  type PermissionAdapter,
  type PhotoFileStore,
} from '../src/services/photoService';

function createMocks(overrides?: {
  platformOS?: string;
  androidApiLevel?: number;
  permissionResult?: 'granted' | 'denied' | 'never_ask_again';
}) {
  const picker: jest.Mocked<ImagePickerAdapter> = {
    launchCamera: jest.fn(async _options => ({
      assets: [{ uri: 'file:///cache/temp_camera.jpg' }],
    })),
    launchImageLibrary: jest.fn(async _options => ({
      assets: [{ uri: 'content://media/external/images/media/42' }],
    })),
  };

  const fileStore: jest.Mocked<PhotoFileStore> = {
    persistPhoto: jest.fn(
      async sourceUri =>
        `file:///app/files/shop_photos/persisted_${sourceUri.split('/').pop()}`,
    ),
    deletePhoto: jest.fn(async _uri => true),
  };

  const permissions: jest.Mocked<PermissionAdapter> = {
    platformOS: overrides?.platformOS ?? 'android',
    androidApiLevel: overrides?.androidApiLevel ?? 35,
    requestAndroidPermission: jest.fn(
      async (_permission, _rationale) =>
        overrides?.permissionResult ?? 'granted',
    ),
  };

  const service = new PhotoService(picker, fileStore, permissions);
  return { service, picker, fileStore, permissions };
}

describe('PhotoService (Shop Photo Capture & Persistence)', () => {
  it('captures a photo via camera after permission is granted and persists it locally', async () => {
    const { service, picker, fileStore, permissions } = createMocks();

    const result = await service.captureShopPhoto();

    expect(permissions.requestAndroidPermission).toHaveBeenCalledTimes(1);
    expect(picker.launchCamera).toHaveBeenCalledTimes(1);
    expect(fileStore.persistPhoto).toHaveBeenCalledWith(
      'file:///cache/temp_camera.jpg',
    );
    expect(result).toEqual({
      status: 'success',
      uri: 'file:///app/files/shop_photos/persisted_temp_camera.jpg',
    });
  });

  it('handles denied and permanently denied camera permissions gracefully', async () => {
    const denied = createMocks({ permissionResult: 'denied' });
    const deniedResult = await denied.service.captureShopPhoto();
    expect(deniedResult.status).toBe('permission_denied');
    if (deniedResult.status === 'permission_denied') {
      expect(deniedResult.canOpenSettings).toBe(false);
    }
    expect(denied.picker.launchCamera).not.toHaveBeenCalled();

    const blocked = createMocks({ permissionResult: 'never_ask_again' });
    const blockedResult = await blocked.service.captureShopPhoto();
    expect(blockedResult.status).toBe('permission_denied');
    if (blockedResult.status === 'permission_denied') {
      expect(blockedResult.canOpenSettings).toBe(true);
    }
    expect(blocked.picker.launchCamera).not.toHaveBeenCalled();
  });

  it('selects a gallery photo on Android 13+ without requesting legacy storage permission and persists it', async () => {
    const { service, picker, fileStore, permissions } = createMocks({
      androidApiLevel: 35,
    });

    const result = await service.selectShopPhotoFromGallery();

    expect(permissions.requestAndroidPermission).not.toHaveBeenCalled();
    expect(picker.launchImageLibrary).toHaveBeenCalledTimes(1);
    expect(fileStore.persistPhoto).toHaveBeenCalledWith(
      'content://media/external/images/media/42',
    );
    expect(result).toEqual({
      status: 'success',
      uri: 'file:///app/files/shop_photos/persisted_42',
    });
  });

  it('requests READ_EXTERNAL_STORAGE on Android 12 and below when choosing from gallery', async () => {
    const { service, permissions } = createMocks({
      androidApiLevel: 31,
      permissionResult: 'denied',
    });

    const result = await service.selectShopPhotoFromGallery();

    expect(permissions.requestAndroidPermission).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('permission_denied');
  });

  it('returns cancelled when the user dismisses the picker and deletes removed photos', async () => {
    const { service, picker, fileStore } = createMocks();
    picker.launchImageLibrary.mockResolvedValueOnce({ didCancel: true });

    const result = await service.selectShopPhotoFromGallery();
    expect(result).toEqual({ status: 'cancelled' });
    expect(fileStore.persistPhoto).not.toHaveBeenCalled();

    await service.removePersistedPhoto(
      'file:///app/files/shop_photos/persisted_42',
    );
    expect(fileStore.deletePhoto).toHaveBeenCalledWith(
      'file:///app/files/shop_photos/persisted_42',
    );
  });

  it('returns clear error results when camera is unavailable', async () => {
    const { service, picker } = createMocks();
    picker.launchCamera.mockResolvedValueOnce({
      errorCode: 'camera_unavailable',
    });

    const result = await service.captureShopPhoto();
    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.message).toContain('Camera is not available');
    }
  });
});

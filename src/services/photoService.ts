import {
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
  type Permission,
} from 'react-native';
import {
  launchCamera,
  launchImageLibrary,
  type CameraOptions,
  type ImageLibraryOptions,
  type ImagePickerResponse,
} from 'react-native-image-picker';

export type PhotoSelectionResult =
  | { status: 'success'; uri: string }
  | { status: 'cancelled' }
  | { status: 'permission_denied'; canOpenSettings: boolean; message: string }
  | { status: 'error'; message: string };

export interface ImagePickerAdapter {
  launchCamera: (options: CameraOptions) => Promise<ImagePickerResponse>;
  launchImageLibrary: (
    options: ImageLibraryOptions,
  ) => Promise<ImagePickerResponse>;
}

export interface PhotoFileStore {
  persistPhoto: (sourceUri: string) => Promise<string>;
  deletePhoto: (uri: string) => Promise<boolean>;
}

export interface PermissionAdapter {
  platformOS: string;
  androidApiLevel: number;
  requestAndroidPermission: (
    permission: Permission,
    rationale: { title: string; message: string; buttonPositive: string },
  ) => Promise<'granted' | 'denied' | 'never_ask_again'>;
}

interface NativePhotoStorageModule {
  persistPhoto?: (sourceUri: string) => Promise<string>;
  deletePhoto?: (uri: string) => Promise<boolean>;
}

const DEFAULT_IMAGE_OPTIONS = {
  mediaType: 'photo' as const,
  quality: 0.8 as const,
  maxWidth: 1600,
  maxHeight: 1600,
};

const defaultImagePickerAdapter: ImagePickerAdapter = {
  launchCamera: options => launchCamera(options),
  launchImageLibrary: options => launchImageLibrary(options),
};

const defaultPhotoFileStore: PhotoFileStore = {
  persistPhoto: async (sourceUri: string) => {
    const nativeModule = NativeModules.PhotoStorage as
      | NativePhotoStorageModule
      | undefined;
    if (nativeModule?.persistPhoto) {
      return nativeModule.persistPhoto(sourceUri);
    }
    return sourceUri;
  },
  deletePhoto: async (uri: string) => {
    const nativeModule = NativeModules.PhotoStorage as
      | NativePhotoStorageModule
      | undefined;
    if (nativeModule?.deletePhoto) {
      return nativeModule.deletePhoto(uri);
    }
    return true;
  },
};

const defaultPermissionAdapter: PermissionAdapter = {
  get platformOS() {
    return Platform.OS;
  },
  get androidApiLevel() {
    return typeof Platform.Version === 'number'
      ? Platform.Version
      : parseInt(String(Platform.Version), 10) || 0;
  },
  requestAndroidPermission: async (permission, rationale) => {
    const alreadyGranted = await PermissionsAndroid.check(permission);
    if (alreadyGranted) {
      return 'granted';
    }
    const result = await PermissionsAndroid.request(permission, rationale);
    if (result === PermissionsAndroid.RESULTS.GRANTED) {
      return 'granted';
    }
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
      return 'never_ask_again';
    }
    return 'denied';
  },
};

export class PhotoService {
  private readonly picker: ImagePickerAdapter;
  private readonly fileStore: PhotoFileStore;
  private readonly permissions: PermissionAdapter;

  constructor(
    picker: ImagePickerAdapter = defaultImagePickerAdapter,
    fileStore: PhotoFileStore = defaultPhotoFileStore,
    permissions: PermissionAdapter = defaultPermissionAdapter,
  ) {
    this.picker = picker;
    this.fileStore = fileStore;
    this.permissions = permissions;
  }

  async captureShopPhoto(): Promise<PhotoSelectionResult> {
    if (this.permissions.platformOS === 'android') {
      const permissionStatus = await this.permissions.requestAndroidPermission(
        PermissionsAndroid.PERMISSIONS.CAMERA,
        {
          title: 'Camera Permission Required',
          message:
            'FieldVisitTracker needs camera access so you can take a photo of the shop front.',
          buttonPositive: 'Allow',
        },
      );

      if (permissionStatus !== 'granted') {
        return {
          status: 'permission_denied',
          canOpenSettings: permissionStatus === 'never_ask_again',
          message:
            permissionStatus === 'never_ask_again'
              ? 'Camera permission is disabled. Enable it in App Settings to take shop photos.'
              : 'Camera permission was denied. Allow camera access or choose a photo from your gallery.',
        };
      }
    }

    try {
      const response = await this.picker.launchCamera({
        ...DEFAULT_IMAGE_OPTIONS,
        cameraType: 'back',
        saveToPhotos: false,
      });
      return this.processPickerResponse(response, 'camera');
    } catch (error) {
      return {
        status: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to open the camera right now.',
      };
    }
  }

  async selectShopPhotoFromGallery(): Promise<PhotoSelectionResult> {
    // Android 13+ uses the system Photo Picker (no storage permission needed).
    if (
      this.permissions.platformOS === 'android' &&
      this.permissions.androidApiLevel > 0 &&
      this.permissions.androidApiLevel < 33
    ) {
      const permissionStatus = await this.permissions.requestAndroidPermission(
        PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
        {
          title: 'Photo Library Permission Required',
          message:
            'FieldVisitTracker needs access to your photos so you can attach a shop front image.',
          buttonPositive: 'Allow',
        },
      );

      if (permissionStatus !== 'granted') {
        return {
          status: 'permission_denied',
          canOpenSettings: permissionStatus === 'never_ask_again',
          message:
            permissionStatus === 'never_ask_again'
              ? 'Storage permission is disabled. Enable it in App Settings to select a photo.'
              : 'Gallery permission was denied.',
        };
      }
    }

    try {
      const response = await this.picker.launchImageLibrary({
        ...DEFAULT_IMAGE_OPTIONS,
        selectionLimit: 1,
      });
      return this.processPickerResponse(response, 'gallery');
    } catch (error) {
      return {
        status: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to open the photo gallery right now.',
      };
    }
  }

  async removePersistedPhoto(uri?: string): Promise<void> {
    const trimmed = uri?.trim();
    if (!trimmed) {
      return;
    }
    try {
      await this.fileStore.deletePhoto(trimmed);
    } catch {
      // Best-effort cleanup for unattached draft photos.
    }
  }

  async openAppSettings(): Promise<void> {
    try {
      await Linking.openSettings();
    } catch {
      // Ignore if settings cannot be opened on a given platform/test env.
    }
  }

  private async processPickerResponse(
    response: ImagePickerResponse,
    source: 'camera' | 'gallery',
  ): Promise<PhotoSelectionResult> {
    if (response.didCancel) {
      return { status: 'cancelled' };
    }

    if (response.errorCode === 'permission') {
      return {
        status: 'permission_denied',
        canOpenSettings: true,
        message:
          source === 'camera'
            ? 'Camera permission is required. Please enable it in App Settings.'
            : 'Photo library permission is required. Please enable it in App Settings.',
      };
    }

    if (response.errorCode === 'camera_unavailable') {
      return {
        status: 'error',
        message:
          'Camera is not available on this device. Try selecting a photo from the gallery instead.',
      };
    }

    if (response.errorCode) {
      return {
        status: 'error',
        message:
          response.errorMessage ??
          `Unable to ${source === 'camera' ? 'capture' : 'select'} photo.`,
      };
    }

    const rawUri = response.assets?.[0]?.uri?.trim();
    if (!rawUri) {
      return {
        status: 'error',
        message: 'No photo was returned by the device.',
      };
    }

    try {
      const persistedUri = await this.fileStore.persistPhoto(rawUri);
      return { status: 'success', uri: persistedUri };
    } catch {
      // Fall back to original URI if native file copy is unavailable.
      return { status: 'success', uri: rawUri };
    }
  }
}

export const photoService = new PhotoService();


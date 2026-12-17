# Field Visit Tracker (Offline-First React Native App)

An offline-first mobile application built with React Native and TypeScript for field agents who visit multiple retail shops throughout the day. Every visit is persisted immediately to local storage first so no field data is ever lost—even without internet connectivity or across app restarts—and automatically synchronizes when connectivity becomes available.

---

## Features

- **Today's Visits Dashboard (`TodayVisitsScreen`)**:
  - Displays all visits recorded today with shop name, outcome, notes, timestamp, and sync status (`Synced`, `Pending`, `Failed`).
  - Summary metrics for **Visits Today**, **Pending Sync**, and **Failed** counts.
  - Real-time **Online / Offline** connectivity badge via NetInfo.
  - **Sync Now** button with loading feedback and pull-to-refresh support.
  - Per-card **Retry** button on failed visits with error details.
  - Meaningful empty state with a direct call-to-action to log the first visit.
  - Built-in **Mock API Failure Simulator** (`0%`, `20%`, `50%`, `100%`) to test failure and retry workflows directly on-device.

- **Log a Visit Form (`LogVisitScreen`)**:
  - Required **Shop Name** input with inline validation.
  - Selectable **Visit Outcome** (`Successful`, `No One Available`, `Shop Closed`, `Follow-up Required`).
  - Optional multiline **Notes** field.
  - Duplicate-submission protection (submission lock + short-window duplicate check).
  - Immediate local persistence regardless of network status, with clear success feedback.

---

## Technology Stack

- **React Native** `0.89.1` (React Native CLI, TypeScript `6.0.3`, React `19.3.0`)
- **Navigation**: `@react-navigation/native` + `@react-navigation/native-stack` + `react-native-screens` + `react-native-safe-area-context`
- **Local Persistence**: `react-native-mmkv` (`4.3.2` via `react-native-nitro-modules`)
- **Connectivity Detection**: `@react-native-community/netinfo`
- **Testing**: `jest` + `@react-native/jest-preset`

---

## Project Structure

```text
src/
  components/
    EmptyState.tsx
    OutcomeBadge.tsx
    StatusBadge.tsx
    SummaryCard.tsx
    VisitCard.tsx
  database/
    mmkv.ts                # MMKV instance & KeyValueStorage interface
  hooks/
    useNetworkStatus.ts    # NetInfo connectivity subscription
    useVisits.tsx          # Shared state, auto-sync on connectivity/foreground
  navigation/
    AppNavigator.tsx       # Native stack navigation
    types.ts
  screens/
    TodayVisitsScreen.tsx
    LogVisitScreen.tsx
  services/
    storageService.ts      # Local-first CRUD & stats backed by MMKV
    mockApi.ts             # Simulated REST endpoint with idempotency & failure rate
    syncService.ts         # Queue processor, concurrency lock & retry logic
  theme/
    colors.ts
  types/
    Visit.ts
  utils/
    dateUtils.ts
    idUtils.ts
```

---

## Installation

1. **Prerequisites**:
   - Node.js `>= 22.11.0`
   - Watchman (`brew install watchman`)
   - For iOS: Xcode & CocoaPods (`bundle install`)
   - For Android: Android Studio, Android SDK, and an Android Emulator or USB-debugged device

2. **Install dependencies**:
   ```bash
   cd FieldVisitTracker
   npm install
   ```

3. **Install iOS CocoaPods** (macOS only, required before running on iOS):
   ```bash
   cd ios
   bundle install
   bundle exec pod install
   cd ..
   ```

---

## Running the App

Start Metro in one terminal:
```bash
npm start
```

### Android
```bash
npm run android
```

### iOS
```bash
npm run ios
```

---

## Offline-First Architecture

```text
[LogVisitScreen]
       │
       ▼ (1) Immediate synchronous write (status: "pending")
[StorageService] ──▶ [MMKV Persistent Storage]  ◀── Source of Truth
       │                                                  ▲
       │ (2) Triggered if online, on reconnect,           │ (4) Update to "synced"
       │     on app foreground, or via "Sync Now"         │     or "failed" (never delete)
       ▼                                                  │
[SyncService (Mutex + NetInfo Check)] ──▶ [MockVisitApi (Idempotent by visit.id)]
```

### Local Persistence & Synchronization Workflow

1. **Write-Local-First**: Saving a visit immediately assigns a unique `id`, sets `createdAt` to an ISO timestamp, sets `syncStatus: "pending"`, and persists the record synchronously to MMKV (`field_visits_v1`).
2. **Survives Restarts**: On app launch, `VisitsProvider` reads directly from MMKV via `StorageService`, restoring all `pending`, `failed`, and `synced` visits.
3. **Automatic Sync**: `VisitsProvider` listens to NetInfo connectivity changes and `AppState` foreground transitions. Whenever the device is online and unsynced visits exist, `SyncService.syncAllPending()` runs FIFO.
4. **Concurrency Lock**: `SyncService` guards against overlapping sync batches using an in-flight promise lock so simultaneous triggers (e.g., reconnect event + manual **Sync Now**) never dispatch duplicate requests.
5. **Failure Resilience**: Failed requests update `syncStatus` to `"failed"`, increment `retryCount`, and record `lastError`—local records are never deleted.
6. **Idempotent Mock API**: `MockVisitApi` indexes synced records by `visit.id` (`Map<string, VisitSyncPayload>`), preventing duplicate server entries when failed visits are retried.

---

## Testing Sync Failures & Retry Behavior

### In the App UI
1. On **Today's Visits**, tap **`Mock Fail: 20%`** in the summary card to open the simulator presets.
2. Select **`100%`** to force all sync requests to fail.
3. Tap **`+ Log a Visit`** and save a visit—it saves locally and transitions to **`Failed`** after the simulated request fails.
4. Switch the preset back to **`0%`** and tap **`Retry`** on the failed card (or **`Sync Now`** at the top) to verify it transitions cleanly to **`Synced`**.

### Airplane / Offline Simulation
- Toggle network off on your simulator/device (note: disabling host Wi-Fi may disconnect Metro on physical devices; using emulator cellular/Wi-Fi toggles keeps Metro over USB/localhost intact).
- Log one or more visits: they remain **`Pending`** and survive closing/reopening the app.
- Restore connectivity: pending visits synchronize automatically.

---

## Running TypeScript Checks, Linting & Unit Tests

- **TypeScript check**:
  ```bash
  npx tsc --noEmit
  ```
- **ESLint check**:
  ```bash
  npm run lint
  ```
- **Unit tests (Jest)**:
  ```bash
  npm test
  ```

Included tests:
- `__tests__/storageService.test.ts`: Verifies local persistence with `"pending"` status across simulated app restarts, validation, duplicate detection, and local retention on failure.
- `__tests__/syncService.test.ts`: Verifies failed sync retention + retry to `"synced"` without duplicate server records, offline queue deferral + automatic sync on reconnect, and concurrent sync coalescing.
- `__tests__/App.test.tsx`: Verifies root application rendering.

---

## Known Limitations

- **Mock API Persistence**: `MockVisitApi` keeps its server-side record map in memory for the current app session rather than an external database.
- **No Exponential Backoff Timer**: Failed visits retry automatically on connectivity restoration, app foregrounding, or manual user action (`Retry` / `Sync Now`), rather than on a background periodic timer.
- **Single-Day Dashboard View**: `TodayVisitsScreen` displays today's visits only; older unsynced visits still sync in the background, but a dedicated history/archive filter is not yet exposed in the UI.

---

## Next Iteration Improvements

1. **Exponential Backoff & Background Tasks**: Schedule automatic retries with exponential backoff and integrate OS background sync (`WorkManager` / `BGTaskScheduler`) for long offline periods.
2. **Real Backend Integration & Auth**: Replace `MockVisitApi` with `fetch` against a real REST endpoint carrying JWT auth and server-assigned conflict resolution.
3. **Visit History & Search**: Add a date filter or History tab to inspect previous days' visits and export daily reports.
4. **Pagination / SQLite Migration**: If visit volume grows to tens of thousands of records with attachments/photos, migrate the storage adapter from MMKV JSON array serialization to SQLite (`op-sqlite`).

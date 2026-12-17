import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Image, Text } from 'react-native';
import { ShopPhotoPicker } from '../src/components/ShopPhotoPicker';
import { SummaryCard } from '../src/components/SummaryCard';
import { VisitCard } from '../src/components/VisitCard';
import type { Visit } from '../src/types/Visit';

function getTextContent(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat()
    .join(' ');
}

describe('Visit UI Components', () => {
  it('renders VisitCard with a shop photo and without a shop photo', async () => {
    const baseVisit: Visit = {
      id: 'visit_1',
      shopName: 'Sunrise Mart',
      outcome: 'Successful',
      notes: 'Restocked shelves',
      createdAt: new Date().toISOString(),
      syncStatus: 'pending',
      retryCount: 0,
    };

    let withoutPhotoTree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      withoutPhotoTree = ReactTestRenderer.create(
        <VisitCard
          visit={baseVisit}
          isSyncingThisVisit={false}
          onRetry={jest.fn()}
        />,
      );
    });

    expect(withoutPhotoTree!.root.findAllByType(Image)).toHaveLength(0);
    expect(getTextContent(withoutPhotoTree!)).toContain('Sunrise Mart');
    expect(getTextContent(withoutPhotoTree!)).toContain('Pending');

    let withPhotoTree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      withPhotoTree = ReactTestRenderer.create(
        <VisitCard
          visit={{
            ...baseVisit,
            id: 'visit_2',
            syncStatus: 'failed',
            retryCount: 2,
            lastError: '503 Unavailable',
            photoUri: 'file:///app/files/shop_photos/front.jpg',
          }}
          isSyncingThisVisit={false}
          onRetry={jest.fn()}
        />,
      );
    });

    const images = withPhotoTree!.root.findAllByType(Image);
    expect(images).toHaveLength(1);
    expect(images[0].props.source).toEqual({
      uri: 'file:///app/files/shop_photos/front.jpg',
    });
    expect(getTextContent(withPhotoTree!)).toContain('Failed');
    expect(getTextContent(withPhotoTree!)).toContain('Attempt 2');

    await ReactTestRenderer.act(async () => {
      withoutPhotoTree?.unmount();
      withPhotoTree?.unmount();
    });
  });

  it('renders ShopPhotoPicker preview, change, and remove controls', async () => {
    const onTakePhoto = jest.fn();
    const onChooseFromGallery = jest.fn();
    const onRemovePhoto = jest.fn();

    let emptyTree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      emptyTree = ReactTestRenderer.create(
        <ShopPhotoPicker
          onTakePhoto={onTakePhoto}
          onChooseFromGallery={onChooseFromGallery}
          onRemovePhoto={onRemovePhoto}
        />,
      );
    });

    expect(emptyTree!.root.findAllByType(Image)).toHaveLength(0);
    expect(getTextContent(emptyTree!)).toContain('Take Photo');
    expect(getTextContent(emptyTree!)).toContain('Choose from Gallery');

    let previewTree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      previewTree = ReactTestRenderer.create(
        <ShopPhotoPicker
          photoUri="file:///app/files/shop_photos/shop.jpg"
          onTakePhoto={onTakePhoto}
          onChooseFromGallery={onChooseFromGallery}
          onRemovePhoto={onRemovePhoto}
        />,
      );
    });

    expect(previewTree!.root.findAllByType(Image)).toHaveLength(1);
    expect(getTextContent(previewTree!)).toContain('Retake');
    expect(getTextContent(previewTree!)).toContain('Gallery');
    expect(getTextContent(previewTree!)).toContain('Remove');

    await ReactTestRenderer.act(async () => {
      emptyTree?.unmount();
      previewTree?.unmount();
    });
  });

  it('renders SummaryCard sync progress and auto-retry backoff status', async () => {
    let syncingTree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      syncingTree = ReactTestRenderer.create(
        <SummaryCard
          stats={{
            totalToday: 3,
            pendingCount: 2,
            failedCount: 0,
            syncedTodayCount: 1,
          }}
          isOnline
          isSyncing
          syncProgress={{ current: 2, total: 3 }}
          lastSyncError={null}
          failureRate={0.2}
          onSyncNow={jest.fn()}
          onChangeFailureRate={jest.fn()}
        />,
      );
    });

    expect(getTextContent(syncingTree!)).toContain('Syncing 2/3...');

    let retryTree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      retryTree = ReactTestRenderer.create(
        <SummaryCard
          stats={{
            totalToday: 1,
            pendingCount: 0,
            failedCount: 1,
            syncedTodayCount: 0,
          }}
          isOnline
          isSyncing={false}
          nextRetryAt={new Date(Date.now() + 8000).toISOString()}
          autoRetryAttempt={2}
          lastSyncError="Server temporarily unavailable"
          failureRate={1}
          onSyncNow={jest.fn()}
          onChangeFailureRate={jest.fn()}
        />,
      );
    });

    expect(getTextContent(retryTree!)).toContain('Auto-retry #2 in');

    await ReactTestRenderer.act(async () => {
      syncingTree?.unmount();
      retryTree?.unmount();
    });
  });
});


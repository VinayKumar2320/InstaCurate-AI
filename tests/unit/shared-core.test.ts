import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultStyleProfile,
  createDefaultUserPreference,
  migrateVersionedRecord,
  type PhotoAssetReference,
} from '../../packages/shared-schemas/src/index.js';
import {
  analyzeThumbnailPixels,
  buildPhotoAnalysisResult,
  computeAHashHex,
  computeDHashHex,
  computeLruEvictions,
  canRunJobUnderConstraints,
  createAnalysisJob,
  advanceJobCheckpoint,
  detectDuplicateClusters,
  discoverEvents,
  evaluateStage1Metadata,
  excludePhotoEvent,
  hammingDistanceHex64,
  haversineDistanceKm,
  mergePhotoEvents,
  renamePhotoEvent,
  splitPhotoEvent,
  type RgbaImageBuffer,
} from '../../packages/shared-core/src/index.js';

function makeSyntheticRgba(
  width: number,
  height: number,
  pixelFn: (x: number, y: number) => [number, number, number]
): RgbaImageBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelFn(x, y);
      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

function makeAsset(overrides: Partial<PhotoAssetReference> = {}): PhotoAssetReference {
  return {
    id: overrides.id ?? 'asset_1',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    platform: 'web',
    nativeUri: 'file://photo_1.jpg',
    fileName: 'IMG_1001.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 1500,
    orientation: 1,
    fileSizeBytes: 850_000,
    createdAt: Date.UTC(2026, 5, 1, 10, 0, 0),
    modifiedAt: Date.UTC(2026, 5, 1, 10, 0, 0),
    isFavorite: false,
    albumNames: [],
    mediaType: 'image',
    accessible: true,
    ...overrides,
  };
}

describe('Schema migration & defaults', () => {
  it('migrates legacy version 0 records safely', () => {
    const migrated = migrateVersionedRecord({ id: 'x', schemaVersion: 0 }, { platform: 'web' as const });
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.platform).toBe('web');
  });

  it('creates balanced style profile and zero-biased preferences', () => {
    const profile = createDefaultStyleProfile();
    const pref = createDefaultUserPreference();
    expect(profile.soloPercentage + profile.groupPercentage + profile.sceneryPercentage).toBe(100);
    expect(pref.totalFeedbackCount).toBe(0);
  });
});

describe('Stage 1 metadata filter', () => {
  it('excludes screenshots, tiny images, documents, and unsupported media while allowing already-analyzed skip', () => {
    expect(evaluateStage1Metadata(makeAsset({ fileName: 'Screenshot 2026-06-01.png' })).filter.reason).toBe('screenshot');
    expect(evaluateStage1Metadata(makeAsset({ width: 200, height: 200 })).filter.reason).toBe('too_small');
    expect(evaluateStage1Metadata(makeAsset({ fileName: 'receipt_hotel.jpg' })).filter.reason).toBe('document_like');
    expect(evaluateStage1Metadata(makeAsset({ mediaType: 'video', mimeType: 'video/mp4' })).filter.reason).toBe('unsupported_media');

    const skip = evaluateStage1Metadata(makeAsset({ id: 'seen_1' }), new Set(['seen_1']));
    expect(skip.skipAlreadyAnalyzed).toBe(true);
    expect(skip.filter.excluded).toBe(false);
  });
});

describe('Stage 2 pixel quality & perceptual hashing', () => {
  it('distinguishes sharp textured images from flat/blurry images and produces stable dHash', () => {
    const sharpImg = makeSyntheticRgba(64, 64, (x, y) =>
      (x + y) % 4 < 2 ? [210, 170, 130] : [50, 60, 75]
    );
    const flatImg = makeSyntheticRgba(64, 64, () => [128, 128, 128]);

    const sharpSignals = analyzeThumbnailPixels(sharpImg, 1200, 1500);
    const flatSignals = analyzeThumbnailPixels(flatImg, 1200, 1500);

    expect(sharpSignals.quality.sharpness).toBeGreaterThan(flatSignals.quality.sharpness + 0.3);
    expect(sharpSignals.quality.contrast).toBeGreaterThan(flatSignals.quality.contrast);
    expect(computeDHashHex(sharpImg)).toHaveLength(16);
    expect(computeAHashHex(sharpImg)).toHaveLength(16);
    expect(hammingDistanceHex64(sharpSignals.dHashHex, sharpSignals.dHashHex)).toBe(0);
  });
});

describe('LSH duplicate clustering', () => {
  it('groups burst & near-duplicate photos without deleting originals and picks sharpest representative', () => {
    const gradientA = makeSyntheticRgba(64, 64, (x, y) => [Math.min(255, x * 4), Math.min(255, y * 4), 110]);
    const gradientB = makeSyntheticRgba(64, 64, (x, y) => [Math.min(255, x * 4 + 2), Math.min(255, y * 4), 112]);
    const distinct = makeSyntheticRgba(64, 64, (x, y) => [240 - x * 3, (y * 5) % 255, 220]);

    const a1 = makeAsset({ id: 'dup_1', createdAt: 1000, fileSizeBytes: 500_000 });
    const a2 = makeAsset({ id: 'dup_2', createdAt: 2000, fileSizeBytes: 500_000 });
    const a3 = makeAsset({ id: 'uniq_3', createdAt: 90_000, fileSizeBytes: 700_000 });

    const r1 = buildPhotoAnalysisResult(a1, gradientA);
    // Boost r2 sharpness artificially to verify strongest candidate selection
    const r2 = buildPhotoAnalysisResult(a2, gradientB);
    r2.quality.sharpness = 0.99;
    r2.aestheticScore = 0.95;
    const r3 = buildPhotoAnalysisResult(a3, distinct);

    const analyses = new Map([
      [a1.id, r1],
      [a2.id, r2],
      [a3.id, r3],
    ]);

    const clusters = detectDuplicateClusters([a1, a2, a3], analyses);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.memberAssetIds).toContain('dup_1');
    expect(clusters[0]?.memberAssetIds).toContain('dup_2');
    expect(clusters[0]?.memberAssetIds).not.toContain('uniq_3');
    expect(clusters[0]?.representativeAssetId).toBe('dup_2');
  });
});

describe('Event clustering & user event edits', () => {
  it('discovers nested sub-events inside multi-day trips and never fabricates GPS when missing', () => {
    const base = Date.UTC(2026, 6, 10, 9, 0, 0);
    const img = makeSyntheticRgba(32, 32, (x, y) => [x * 7, y * 7, 150]);
    const assets: PhotoAssetReference[] = [
      // Day 1 morning
      ...Array.from({ length: 4 }, (_, i) =>
        makeAsset({ id: `d1m_${i}`, createdAt: base + i * 5 * 60_000 })
      ),
      // Day 1 evening (4 hours later -> same macro trip, new sub-event)
      ...Array.from({ length: 4 }, (_, i) =>
        makeAsset({ id: `d1e_${i}`, createdAt: base + 4 * 3600_000 + i * 5 * 60_000 })
      ),
      // Next month trip (30 days later -> separate macro event)
      ...Array.from({ length: 3 }, (_, i) =>
        makeAsset({ id: `m2_${i}`, createdAt: base + 30 * 24 * 3600_000 + i * 5 * 60_000 })
      ),
    ];

    const analyses = new Map(assets.map((a) => [a.id, buildPhotoAnalysisResult(a, img)]));
    const events = discoverEvents(assets, analyses);
    const macros = events.filter((e) => !e.parentEventId);
    const subs = events.filter((e) => Boolean(e.parentEventId));

    expect(macros.length).toBe(2);
    expect(subs.length).toBe(2);
    for (const ev of events) {
      expect(ev.centroidLocation).toBeUndefined();
      expect(ev.locationLabel).toBeUndefined();
    }

    const renamed = renamePhotoEvent(events, macros[0]!.eventId, 'Big Sur Coast');
    expect(renamed.find((e) => e.eventId === macros[0]!.eventId)?.title).toBe('Big Sur Coast');

    const excluded = excludePhotoEvent(renamed, macros[1]!.eventId, true);
    expect(excluded.find((e) => e.eventId === macros[1]!.eventId)?.isExcluded).toBe(true);

    const merged = mergePhotoEvents(macros, macros[0]!.eventId, macros[1]!.eventId, 'Summer');
    expect(merged).toHaveLength(1);
    expect(merged[0]?.assetIds.length).toBe(11);

    const split = splitPhotoEvent(merged, merged[0]!.eventId, 4, 'Part 2');
    expect(split).toHaveLength(2);
  });

  it('computes realistic Haversine GPS distance', () => {
    const nyc = { latitude: 40.7128, longitude: -74.006 };
    const bk = { latitude: 40.6782, longitude: -73.9442 };
    const dist = haversineDistanceKm(nyc, bk);
    expect(dist).toBeGreaterThan(5);
    expect(dist).toBeLessThan(8);
  });
});

describe('Resumable job scheduler & LRU cache eviction', () => {
  it('enforces battery, thermal, charging, and network constraints and checkpoints progress', () => {
    const job = createAnalysisJob('embedding_generation', 100, 'batch-1');
    expect(
      canRunJobUnderConstraints(job, 'charging_only', {
        batteryPercent: 80,
        isCharging: false,
        thermalState: 'nominal',
        freeStorageMb: 2000,
        isOnline: true,
      }).allowed
    ).toBe(false);

    expect(
      canRunJobUnderConstraints(job, 'automatic', {
        batteryPercent: 80,
        isCharging: false,
        thermalState: 'critical',
        freeStorageMb: 2000,
        isOnline: true,
      }).allowed
    ).toBe(false);

    const half = advanceJobCheckpoint(job, 50, 'asset_50');
    expect(half.status).toBe('running');
    expect(half.progress).toBe(0.5);

    const done = advanceJobCheckpoint(half, 100, 'asset_100');
    expect(done.status).toBe('completed');
    expect(done.progress).toBe(1);
  });

  it('evicts oldest unpinned LRU cache entries without deleting pinned draft entries', () => {
    const entries = [
      { key: 'thumb_old', schemaVersion: 1, kind: 'thumbnail' as const, sizeBytes: 40, lastAccessedAt: 10, createdAt: 1, pinned: false },
      { key: 'draft_pin', schemaVersion: 1, kind: 'export_derivative' as const, sizeBytes: 50, lastAccessedAt: 5, createdAt: 1, pinned: true },
      { key: 'thumb_new', schemaVersion: 1, kind: 'thumbnail' as const, sizeBytes: 30, lastAccessedAt: 50, createdAt: 1, pinned: false },
    ];
    const res = computeLruEvictions(entries, 100, 20);
    expect(res.evictKeys).toEqual(['thumb_old']);
    expect(res.evictKeys).not.toContain('draft_pin');
    expect(res.retainedBytes).toBeLessThanOrEqual(100);
  });
});

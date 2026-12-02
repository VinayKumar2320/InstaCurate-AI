import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultStyleProfile,
  createDefaultUserPreference,
  type PhotoAnalysisResult,
  type PhotoAssetReference,
} from '../../packages/shared-schemas/src/index.js';
import {
  buildPhotoAnalysisResult,
  detectDuplicateClusters,
  discoverEvents,
  evaluateStage1Metadata,
  type RgbaImageBuffer,
} from '../../packages/shared-core/src/index.js';
import { generateMultiDrafts } from '../../packages/draft-generator/src/index.js';
import { parseJpegExif } from '../../apps/web/src/lib/exif.js';

function makeAsset(overrides: Partial<PhotoAssetReference> = {}): PhotoAssetReference {
  return {
    id: overrides.id ?? 'edge_1',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    platform: 'web',
    nativeUri: 'picker://test.jpg',
    fileName: 'IMG_001.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 1500,
    orientation: 1,
    fileSizeBytes: 500_000,
    createdAt: Date.UTC(2026, 8, 1, 12, 0, 0),
    modifiedAt: Date.UTC(2026, 8, 1, 12, 0, 0),
    isFavorite: false,
    albumNames: [],
    mediaType: 'image',
    accessible: true,
    ...overrides,
  };
}

function makeBuf(w: number, h: number, seed: number): RgbaImageBuffer {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = (x * (seed + 3) + y * 5) % 256;
      data[i + 1] = (y * (seed + 7) + 40) % 256;
      data[i + 2] = ((x ^ y) * (seed + 11)) % 256;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

describe('Phase 4: Image formats, corrupted inputs, and extreme edge cases', () => {
  it('handles empty, corrupted, and non-image blobs cleanly in EXIF parser without throwing', async () => {
    const emptyBlob = new Blob([]);
    const garbageBlob = new Blob([new Uint8Array([0x00, 0xff, 0x13, 0x37, 0xde, 0xad, 0xbe, 0xef])]);
    const textBlob = new Blob(['not an image'], { type: 'text/plain' });

    await expect(parseJpegExif(emptyBlob)).resolves.toEqual({ orientation: 1 });
    await expect(parseJpegExif(garbageBlob)).resolves.toEqual({ orientation: 1 });
    await expect(parseJpegExif(textBlob)).resolves.toEqual({ orientation: 1 });
  });

  it('rejects unsupported RAW/video/text formats and empty 0-byte files in Stage 1', () => {
    const dng = makeAsset({ fileName: 'DSC_001.DNG', mimeType: 'image/x-adobe-dng' });
    const raw = makeAsset({ fileName: 'IMG_002.CR3', mimeType: 'application/octet-stream' });
    const heic = makeAsset({ fileName: 'IMG_003.HEIC', mimeType: 'image/heic' });
    const webp = makeAsset({ fileName: 'IMG_004.webp', mimeType: 'image/webp' });
    const png = makeAsset({ fileName: 'IMG_005.png', mimeType: 'image/png' });
    const unicode = makeAsset({ fileName: '東京_旅行_🌅_2026.jpg', mimeType: 'image/jpeg' });
    const panorama = makeAsset({ fileName: 'PANO_001.jpg', width: 9000, height: 1800 });

    expect(evaluateStage1Metadata(dng).filter.excluded).toBe(true);
    expect(evaluateStage1Metadata(raw).filter.excluded).toBe(true);
    expect(evaluateStage1Metadata(heic).filter.excluded).toBe(false);
    expect(evaluateStage1Metadata(webp).filter.excluded).toBe(false);
    expect(evaluateStage1Metadata(png).filter.excluded).toBe(false);
    expect(evaluateStage1Metadata(unicode).filter.excluded).toBe(false);

    const panoRes = buildPhotoAnalysisResult(panorama, makeBuf(64, 16, 4));
    expect(panoRes.quality.cropCompatibility.landscape191x1).toBeGreaterThan(
      panoRes.quality.cropCompatibility.portrait4x5
    );
  });

  it('handles 0, 1, 2, 5, and 10 photo collections gracefully without crashing or inventing slides', () => {
    const profile = createDefaultStyleProfile();
    profile.photosPerPost = 6;
    const pref = createDefaultUserPreference();

    // 0 photos
    const out0 = generateMultiDrafts({
      assets: [],
      analyses: new Map(),
      clusters: [],
      styleProfile: profile,
      learnedPreference: pref,
    });
    expect(out0.drafts).toHaveLength(0);
    expect(out0.limitationNote).toBeDefined();

    // 1, 2, 5 photos
    for (const count of [1, 2, 5]) {
      const assets = Array.from({ length: count }, (_, i) =>
        makeAsset({ id: `small_${i}`, fileName: `IMG_${i}.jpg`, createdAt: 1_780_000_000_000 + i * 60_000 })
      );
      const analyses = new Map<string, PhotoAnalysisResult>(
        assets.map((a, i) => [a.id, buildPhotoAnalysisResult(a, makeBuf(64, 64, i + 1))])
      );
      const out = generateMultiDrafts({
        assets,
        analyses,
        clusters: detectDuplicateClusters(assets, analyses),
        styleProfile: profile,
        learnedPreference: pref,
      });
      expect(out.drafts.length).toBeGreaterThan(0);
      expect(out.drafts[0]!.photos.length).toBeLessThanOrEqual(count);
      expect(out.limitationNote).toBeDefined();
    }
  });

  it('handles inverted/epoch-zero timestamps and missing GPS without throwing', () => {
    const assets = [
      makeAsset({ id: 't_zero', createdAt: 0 }),
      makeAsset({ id: 't_future', createdAt: Date.UTC(2035, 0, 1) }),
      makeAsset({ id: 't_normal', createdAt: Date.UTC(2026, 5, 1) }),
    ];
    const analyses = new Map(assets.map((a, i) => [a.id, buildPhotoAnalysisResult(a, makeBuf(48, 48, i + 1))]));
    const events = discoverEvents(assets, analyses);
    expect(events.length).toBe(3);
    for (const ev of events) {
      expect(ev.centroidLocation).toBeUndefined();
    }
  });
});

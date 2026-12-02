import { describe, expect, it } from 'vitest';
import {
  buildPhotoAnalysisResult,
  computeLruEvictions,
  detectDuplicateClusters,
  evaluateStage1Metadata,
} from '../../packages/shared-core/dist/index.js';
import {
  CURRENT_SCHEMA_VERSION,
  type PhotoAssetReference,
  type PhotoAnalysisResult,
} from '../../packages/shared-schemas/dist/index.js';

function makeAsset(id: string, overrides: Partial<PhotoAssetReference> = {}): PhotoAssetReference {
  return {
    id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    platform: 'web',
    nativeUri: `picker://${id}.jpg`,
    fileName: `${id}.jpg`,
    mimeType: 'image/jpeg',
    width: 1080,
    height: 1350,
    orientation: 1,
    fileSizeBytes: 512_000,
    createdAt: 1_785_000_000_000,
    modifiedAt: 1_785_000_000_000,
    isFavorite: false,
    albumNames: ['Camera'],
    mediaType: 'image',
    accessible: true,
    ...overrides,
  };
}

describe('QA Bug-Fix Regression Tests', () => {
  it('does not falsely merge exposed vs blown-out cross-time photos with similar gradient hashes', () => {
    const a1 = makeAsset('normal', { createdAt: 1_785_000_000_000 });
    const a2 = makeAsset('overexp', { createdAt: 1_785_050_000_000, fileSizeBytes: 519_000 });

    const baseRes: PhotoAnalysisResult = {
      assetId: 'normal',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      processingVersion: 1,
      analyzedAt: Date.now(),
      stage1Excluded: false,
      userRecovered: false,
      category: 'landscape',
      categoryConfidence: 0.75,
      secondaryTags: ['scenic'],
      dHashHex: '8888888888888888',
      aHashHex: '8888888888888888',
      quality: {
        sharpness: 0.8,
        blurRisk: 0.1,
        exposure: 0.85,
        contrast: 0.72,
        highlightClipping: 0.02,
        shadowClipping: 0.02,
        colorfulness: 0.65,
        warmth: 0.18,
        compositionScore: 0.8,
        cropCompatibility: { portrait4x5: 0.9, square1x1: 0.8, landscape191x1: 0.7, bestAspect: '4:5', overall: 0.9 },
        dominantColorsHex: ['#306090'],
      },
      faces: { faceCount: 0, subjectProminence: 0.5 },
      aestheticScore: 0.82,
      modelSource: 'heuristic_baseline',
      inferenceMs: 2,
    };

    const overexpRes: PhotoAnalysisResult = {
      ...baseRes,
      assetId: 'overexp',
      quality: {
        ...baseRes.quality,
        exposure: 0.25,
        highlightClipping: 0.72,
        colorfulness: 0.15,
        warmth: -0.05,
      },
      aestheticScore: 0.31,
    };

    const clusters = detectDuplicateClusters(
      [a1, a2],
      new Map([
        ['normal', baseRes],
        ['overexp', overexpRes],
      ])
    );
    expect(clusters).toHaveLength(0);
  });

  it('classifies square vivid plated warm dish as food instead of portrait', () => {
    const w = 64;
    const h = 64;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const dx = x - 32;
        const dy = y - 32;
        const r2 = dx * dx + dy * dy;
        if (r2 < 14 * 14) {
          rgba[i] = 192;
          rgba[i + 1] = 84;
          rgba[i + 2] = 36;
        } else if (r2 < 24 * 24) {
          rgba[i] = 248;
          rgba[i + 1] = 245;
          rgba[i + 2] = 240;
        } else {
          rgba[i] = 150;
          rgba[i + 1] = 120;
          rgba[i + 2] = 88;
        }
        rgba[i + 3] = 255;
      }
    }
    const foodAsset = makeAsset('food_plate', { width: 1080, height: 1080 });
    const res = buildPhotoAnalysisResult(foodAsset, { width: w, height: h, data: rgba });
    expect(res.category).toBe('food');
  });

  it('preserves valid PNG camera exports while filtering Screenshots and RAW metadata', () => {
    const pngPhoto = makeAsset('png_cam', { fileName: 'IMG_2048.png', mimeType: 'image/png' });
    const screenshot = makeAsset('ss', { fileName: 'Screenshot_2026-08-01.png', mimeType: 'image/png' });
    const rawFile = makeAsset('raw1', { fileName: 'DSC0012.dng', mimeType: 'image/x-raw', mediaType: 'unsupported' });

    expect(evaluateStage1Metadata(pngPhoto).filter.excluded).toBe(false);
    expect(evaluateStage1Metadata(screenshot).filter.excluded).toBe(true);
    expect(evaluateStage1Metadata(rawFile).filter.excluded).toBe(true);
  });

  it('keeps pinned draft thumbnails during LRU eviction', () => {
    const { evictKeys } = computeLruEvictions(
      [
        { key: 'pinned_old', schemaVersion: 1, kind: 'thumbnail', sizeBytes: 400, lastAccessedAt: 100, createdAt: 100, pinned: true },
        { key: 'unpinned_old', schemaVersion: 1, kind: 'thumbnail', sizeBytes: 400, lastAccessedAt: 200, createdAt: 200, pinned: false },
        { key: 'unpinned_new', schemaVersion: 1, kind: 'thumbnail', sizeBytes: 400, lastAccessedAt: 500, createdAt: 500, pinned: false },
      ],
      900,
      300
    );
    expect(evictKeys).toContain('unpinned_old');
    expect(evictKeys).not.toContain('pinned_old');
  });
});

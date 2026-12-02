import type {
  FaceAnalysisSummary,
  PhotoAnalysisResult,
  PhotoAssetReference,
  PhotoCategory,
  QualityMetrics,
} from '@instacurate/shared-schemas';
import { CURRENT_SCHEMA_VERSION } from '@instacurate/shared-schemas';

export interface RgbaImageBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface NeuralSignalHint {
  category?: PhotoCategory;
  categoryConfidence?: number;
  secondaryTags?: string[];
  faces?: Partial<FaceAnalysisSummary>;
  modelSource?: PhotoAnalysisResult['modelSource'];
}

function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/**
 * Downsamples an RGBA buffer to targetW x targetH using bilinear/box sampling.
 */
function sampleGrayGrid(buf: RgbaImageBuffer, targetW: number, targetH: number): Float32Array {
  const out = new Float32Array(targetW * targetH);
  const { width, height, data } = buf;
  for (let y = 0; y < targetH; y++) {
    const sy = Math.min(height - 1, Math.floor(((y + 0.5) * height) / targetH));
    for (let x = 0; x < targetW; x++) {
      const sx = Math.min(width - 1, Math.floor(((x + 0.5) * width) / targetW));
      const idx = (sy * width + sx) * 4;
      const r = data[idx] ?? 0;
      const g = data[idx + 1] ?? 0;
      const b = data[idx + 2] ?? 0;
      out[y * targetW + x] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }
  return out;
}

function bitsToHex64(high32: number, low32: number): string {
  const hi = (high32 >>> 0).toString(16).padStart(8, '0');
  const lo = (low32 >>> 0).toString(16).padStart(8, '0');
  return `${hi}${lo}`;
}

export function computeDHashHex(buf: RgbaImageBuffer): string {
  const grid = sampleGrayGrid(buf, 9, 8);
  let high = 0;
  let low = 0;
  let bitIndex = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = grid[y * 9 + x] ?? 0;
      const right = grid[y * 9 + x + 1] ?? 0;
      const bit = left > right ? 1 : 0;
      if (bitIndex < 32) {
        high = (high << 1) | bit;
      } else {
        low = (low << 1) | bit;
      }
      bitIndex++;
    }
  }
  return bitsToHex64(high, low);
}

export function computeAHashHex(buf: RgbaImageBuffer): string {
  const grid = sampleGrayGrid(buf, 8, 8);
  let sum = 0;
  for (let i = 0; i < 64; i++) sum += grid[i] ?? 0;
  const mean = sum / 64;
  let high = 0;
  let low = 0;
  for (let i = 0; i < 64; i++) {
    const bit = (grid[i] ?? 0) >= mean ? 1 : 0;
    if (i < 32) high = (high << 1) | bit;
    else low = (low << 1) | bit;
  }
  return bitsToHex64(high, low);
}

function popcount32(x: number): number {
  let v = x >>> 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function hammingDistanceHex64(aHex: string, bHex: string): number {
  if (aHex.length !== 16 || bHex.length !== 16) return 64;
  const aHi = parseInt(aHex.slice(0, 8), 16) >>> 0;
  const aLo = parseInt(aHex.slice(8, 16), 16) >>> 0;
  const bHi = parseInt(bHex.slice(0, 8), 16) >>> 0;
  const bLo = parseInt(bHex.slice(8, 16), 16) >>> 0;
  return popcount32(aHi ^ bHi) + popcount32(aLo ^ bLo);
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    clampByte(r).toString(16).padStart(2, '0') +
    clampByte(g).toString(16).padStart(2, '0') +
    clampByte(b).toString(16).padStart(2, '0')
  );
}

export function computeCropCompatibility(width: number, height: number): QualityMetrics['cropCompatibility'] {
  if (width <= 0 || height <= 0) {
    return { portrait4x5: 0.5, square1x1: 0.5, landscape191x1: 0.5, bestAspect: '1:1', overall: 0.5 };
  }
  const ratio = width / height;
  const fit = (target: number) => clamp01(1 - Math.abs(Math.log(ratio / target)) / 1.1);
  const portrait4x5 = fit(0.8);
  const square1x1 = fit(1.0);
  const landscape191x1 = fit(1.91);

  let bestAspect: '4:5' | '1:1' | '1.91:1' = '1:1';
  let best = square1x1;
  if (portrait4x5 > best) {
    best = portrait4x5;
    bestAspect = '4:5';
  }
  if (landscape191x1 > best) {
    best = landscape191x1;
    bestAspect = '1.91:1';
  }
  return {
    portrait4x5,
    square1x1,
    landscape191x1,
    bestAspect,
    overall: best,
  };
}

export function analyzeThumbnailPixels(
  buf: RgbaImageBuffer,
  originalWidth: number,
  originalHeight: number
): { quality: QualityMetrics; dHashHex: string; aHashHex: string; skyFraction: number; greenFraction: number; skinLikeFraction: number; warmFoodFraction: number; centerEdgeEnergy: number } {
  const { width, height, data } = buf;
  const pixelCount = Math.max(1, width * height);
  const luma = new Float32Array(pixelCount);

  let lumaSum = 0;
  let highlightsClipped = 0;
  let shadowsClipped = 0;
  let rgSum = 0;
  let rgSqSum = 0;
  let ybSum = 0;
  let ybSqSum = 0;
  let warmDeltaSum = 0;
  let skyCount = 0;
  let greenCount = 0;
  let skinCount = 0;
  let warmFoodCount = 0;

  // Coarse 8-bucket color quantization for dominant palette
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pIdx = y * width + x;
      const i = pIdx * 4;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      luma[pIdx] = lum;
      lumaSum += lum;

      if (lum >= 248) highlightsClipped++;
      if (lum <= 7) shadowsClipped++;

      const rg = r - g;
      const yb = 0.5 * (r + g) - b;
      rgSum += rg;
      rgSqSum += rg * rg;
      ybSum += yb;
      ybSqSum += yb * yb;
      warmDeltaSum += (r - b) / 255;

      // Top 40% blue sky indicator
      if (y < height * 0.45 && b > r + 18 && b > g + 5 && lum > 95) {
        skyCount++;
      }
      // Foliage/nature indicator
      if (g > r + 10 && g > b + 12 && lum > 35 && lum < 210) {
        greenCount++;
      }
      // Simple skin-tone chromatic region (heuristic only, never biometric)
      if (r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15 && r - b > 20) {
        skinCount++;
      }
      if (r > 130 && g > 70 && b < 110 && r - b > 45) {
        warmFoodCount++;
      }

      const qr = r >> 5;
      const qg = g >> 5;
      const qb = b >> 5;
      const key = (qr << 6) | (qg << 3) | qb;
      const entry = buckets.get(key);
      if (entry) {
        entry.count++;
        entry.r += r;
        entry.g += g;
        entry.b += b;
      } else {
        buckets.set(key, { count: 1, r, g, b });
      }
    }
  }

  const meanLuma = lumaSum / pixelCount;
  let lumaVarSum = 0;
  for (let i = 0; i < pixelCount; i++) {
    const diff = (luma[i] ?? 0) - meanLuma;
    lumaVarSum += diff * diff;
  }
  const lumaStd = Math.sqrt(lumaVarSum / pixelCount);

  // Laplacian variance sharpness + rule-of-thirds / center edge energy
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  let thirdsEdgeSum = 0;
  let centerEdgeSum = 0;
  let totalEdgeSum = 0;

  for (let y = 1; y < height - 1; y++) {
    const ny = y / height;
    const nearThirdY = Math.abs(ny - 1 / 3) < 0.1 || Math.abs(ny - 2 / 3) < 0.1;
    const inCenterY = ny > 0.25 && ny < 0.75;
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const center = luma[idx] ?? 0;
      const lap =
        (luma[idx - 1] ?? 0) +
        (luma[idx + 1] ?? 0) +
        (luma[idx - width] ?? 0) +
        (luma[idx + width] ?? 0) -
        4 * center;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;

      const edgeMag = Math.abs(lap);
      totalEdgeSum += edgeMag;
      const nx = x / width;
      const nearThirdX = Math.abs(nx - 1 / 3) < 0.1 || Math.abs(nx - 2 / 3) < 0.1;
      if (nearThirdX || nearThirdY) thirdsEdgeSum += edgeMag;
      if (inCenterY && nx > 0.25 && nx < 0.75) centerEdgeSum += edgeMag;
    }
  }

  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const lapVar = lapCount > 0 ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0;
  // Normalize Laplacian variance using log curve so smooth portraits vs textured scenes scale cleanly
  const sharpness = clamp01(Math.log1p(lapVar) / 7.2);
  const blurRisk = clamp01(1 - sharpness);

  // Exposure peaks around mid-gray (128 / 255), gently penalizing crushed darks or blown whites
  const normMean = meanLuma / 255;
  const exposure = clamp01(1 - Math.abs(normMean - 0.48) * 1.9);
  const contrast = clamp01(lumaStd / 70);
  const highlightClipping = highlightsClipped / pixelCount;
  const shadowClipping = shadowsClipped / pixelCount;

  // Hasler-Süsstrunk colorfulness metric normalized
  const rgMean = rgSum / pixelCount;
  const ybMean = ybSum / pixelCount;
  const rgStd = Math.sqrt(Math.max(0, rgSqSum / pixelCount - rgMean * rgMean));
  const ybStd = Math.sqrt(Math.max(0, ybSqSum / pixelCount - ybMean * ybMean));
  const colorfulnessRaw = Math.sqrt(rgStd * rgStd + ybStd * ybStd) + 0.3 * Math.sqrt(rgMean * rgMean + ybMean * ybMean);
  const colorfulness = clamp01(colorfulnessRaw / 85);
  const warmth = Math.max(-1, Math.min(1, (warmDeltaSum / pixelCount) * 2.2));

  const thirdsShare = totalEdgeSum > 0 ? thirdsEdgeSum / totalEdgeSum : 0.3;
  const centerEdgeEnergy = totalEdgeSum > 0 ? centerEdgeSum / totalEdgeSum : 0.3;
  const compositionScore = clamp01(0.45 + thirdsShare * 1.15 - Math.abs(centerEdgeEnergy - 0.38) * 0.4);

  const dominantColorsHex = [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((b) => rgbToHex(b.r / b.count, b.g / b.count, b.b / b.count));

  const cropCompatibility = computeCropCompatibility(originalWidth || width, originalHeight || height);

  return {
    quality: {
      sharpness,
      blurRisk,
      exposure,
      contrast,
      highlightClipping,
      shadowClipping,
      colorfulness,
      warmth,
      compositionScore,
      cropCompatibility,
      dominantColorsHex,
    },
    dHashHex: computeDHashHex(buf),
    aHashHex: computeAHashHex(buf),
    skyFraction: skyCount / pixelCount,
    greenFraction: greenCount / pixelCount,
    skinLikeFraction: skinCount / pixelCount,
    warmFoodFraction: warmFoodCount / pixelCount,
    centerEdgeEnergy,
  };
}

function inferBaselineCategory(
  asset: PhotoAssetReference,
  signals: ReturnType<typeof analyzeThumbnailPixels>
): { category: PhotoCategory; confidence: number; tags: string[]; faces: FaceAnalysisSummary } {
  const { quality, skyFraction, greenFraction, skinLikeFraction, warmFoodFraction, centerEdgeEnergy } = signals;
  const hour = new Date(asset.createdAt).getHours();
  const isNightHour = hour >= 20 || hour <= 4;
  const tags: string[] = [];

  if (quality.warmth > 0.15) tags.push('warm_light');
  else if (quality.warmth < -0.15) tags.push('cool_tone');
  if (quality.colorfulness > 0.55) tags.push('vibrant');
  if (quality.contrast > 0.65) tags.push('high_contrast');
  if (skyFraction > 0.12) tags.push('open_sky');
  if (greenFraction > 0.18) tags.push('foliage');

  const aspect = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1;

  const isDarkMean = quality.exposure < 0.42 || quality.shadowClipping > 0.32;
  // Night photography (also detects genuinely dark frames regardless of clock hour)
  if (((isNightHour && quality.exposure < 0.68) || isDarkMean) && skyFraction < 0.08) {
    tags.push('evening');
    return {
      category: 'night',
      confidence: 0.68,
      tags,
      faces: { faceCount: skinLikeFraction > 0.12 ? 1 : 0, subjectProminence: centerEdgeEnergy },
    };
  }

  // Beach / coastal horizon before skin check so warm sand isn't mistaken for skin
  if (skyFraction > 0.25 && warmFoodFraction > 0.15 && skinLikeFraction < 0.32) {
    tags.push('coastal');
    return {
      category: 'landscape',
      confidence: 0.68,
      tags,
      faces: { faceCount: 0, subjectProminence: 0.45 },
    };
  }

  // Warm plated food check before skin heuristic
  if (
    warmFoodFraction > 0.12 &&
    skyFraction < 0.05 &&
    Math.abs(aspect - 1) < 0.25 &&
    quality.colorfulness > 0.34
  ) {
    tags.push('dining');
    return {
      category: 'food',
      confidence: 0.6,
      tags,
      faces: { faceCount: 0, subjectProminence: centerEdgeEnergy },
    };
  }

  // Group vs Solo portrait heuristic (refined by neural/Vision face detector when available)
  if (skinLikeFraction > 0.2 && aspect > 1.05) {
    tags.push('people', 'social');
    return {
      category: 'group_photo',
      confidence: 0.58,
      tags,
      faces: {
        faceCount: 3,
        faceVisibilityConfidence: 0.7,
        eyesOpenConfidence: 0.72,
        subjectProminence: clamp01(0.45 + centerEdgeEnergy * 0.5),
      },
    };
  }

  if (skinLikeFraction > 0.11 && aspect <= 1.1) {
    tags.push('portrait');
    return {
      category: 'solo_portrait',
      confidence: 0.62,
      tags,
      faces: {
        faceCount: 1,
        faceVisibilityConfidence: 0.78,
        eyesOpenConfidence: 0.78,
        subjectProminence: clamp01(0.5 + centerEdgeEnergy * 0.5),
      },
    };
  }

  if (skyFraction > 0.16 && greenFraction > 0.12) {
    tags.push('scenic');
    return {
      category: 'landscape',
      confidence: 0.72,
      tags,
      faces: { faceCount: 0, subjectProminence: 0.45 },
    };
  }

  if (greenFraction > 0.26) {
    tags.push('outdoors');
    return {
      category: 'nature',
      confidence: 0.65,
      tags,
      faces: { faceCount: 0, subjectProminence: 0.45 },
    };
  }

  if (skyFraction > 0.14 && quality.contrast > 0.42) {
    tags.push('urban');
    return {
      category: 'architecture',
      confidence: 0.58,
      tags,
      faces: { faceCount: 0, subjectProminence: 0.5 },
    };
  }

  if (centerEdgeEnergy > 0.46) {
    tags.push('texture');
    return {
      category: 'detail',
      confidence: 0.52,
      tags,
      faces: { faceCount: 0, subjectProminence: centerEdgeEnergy },
    };
  }

  return {
    category: aspect > 1.25 ? 'landscape' : 'candid_moment',
    confidence: 0.5,
    tags,
    faces: { faceCount: 0, subjectProminence: centerEdgeEnergy },
  };
}

export function buildPhotoAnalysisResult(
  asset: PhotoAssetReference,
  thumbnail: RgbaImageBuffer,
  neuralHint?: NeuralSignalHint,
  inferenceMs = 0
): PhotoAnalysisResult {
  const pixelSignals = analyzeThumbnailPixels(thumbnail, asset.width, asset.height);
  const baseline = inferBaselineCategory(asset, pixelSignals);

  const category = neuralHint?.category ?? baseline.category;
  const categoryConfidence = neuralHint?.categoryConfidence ?? baseline.confidence;
  const secondaryTags = Array.from(new Set([...baseline.tags, ...(neuralHint?.secondaryTags ?? [])]));
  const faces: FaceAnalysisSummary = {
    ...baseline.faces,
    ...(neuralHint?.faces ?? {}),
  };

  const q = pixelSignals.quality;
  const clippingPenalty = Math.min(0.25, (q.highlightClipping + q.shadowClipping) * 0.45);
  const aestheticScore = clamp01(
    0.28 * q.compositionScore +
      0.26 * q.exposure +
      0.22 * q.contrast +
      0.14 * q.colorfulness +
      0.1 * q.sharpness -
      clippingPenalty
  );

  return {
    assetId: asset.id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    processingVersion: 1,
    analyzedAt: Date.now(),
    stage1Excluded: false,
    userRecovered: false,
    category,
    categoryConfidence,
    secondaryTags,
    dHashHex: pixelSignals.dHashHex,
    aHashHex: pixelSignals.aHashHex,
    quality: q,
    faces,
    aestheticScore,
    modelSource: neuralHint?.modelSource ?? 'heuristic_baseline',
    inferenceMs,
  };
}

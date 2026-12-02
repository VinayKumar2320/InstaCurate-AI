import {
  CURRENT_SCHEMA_VERSION,
  type PhotoAnalysisResult,
  type PhotoAssetReference,
  type PhotoCategory,
} from '@instacurate/shared-schemas';
import {
  buildPhotoAnalysisResult,
  evaluateStage1Metadata,
  type NeuralSignalHint,
} from '@instacurate/shared-core';

export interface AnalyzeWorkerRequest {
  type: 'analyze_batch';
  assets: Array<{ asset: PhotoAssetReference; blob: Blob }>;
  alreadyAnalyzedIds: string[];
  enableNeuralModel: boolean;
  allowNetworkFetch?: boolean;
  modelUrl?: string;
  expectedSha256?: string;
}

export interface AnalyzeWorkerMessage {
  type: 'progress' | 'item_done' | 'batch_complete' | 'error';
  processed?: number;
  total?: number;
  result?: PhotoAnalysisResult;
  thumbnailBlob?: Blob;
  updatedWidth?: number;
  updatedHeight?: number;
  assetId?: string;
  message?: string;
}

// ImageNet-1K class index mapping to InstaCurate semantic categories
function mapImageNetClassToCategory(classIdx: number): { category: PhotoCategory; tag: string } | null {
  if (classIdx >= 923 && classIdx <= 969) return { category: 'food', tag: 'culinary' };
  if (classIdx >= 970 && classIdx <= 980) return { category: 'landscape', tag: 'scenery' };
  if (classIdx >= 981 && classIdx <= 998) return { category: 'nature', tag: 'botanical' };
  if (classIdx >= 0 && classIdx <= 397) return { category: 'nature', tag: 'wildlife_nature' };
  if (
    [409, 410, 425, 449, 460, 483, 497, 498, 536, 538, 663, 668, 698, 706, 718, 762, 833, 858, 900].includes(classIdx)
  ) {
    return { category: 'architecture', tag: 'landmark_structure' };
  }
  if (
    [407, 436, 444, 466, 468, 510, 569, 609, 621, 654, 671, 705, 717, 734, 751, 757, 779, 817, 829, 847, 864, 866, 874].includes(
      classIdx
    )
  ) {
    return { category: 'street', tag: 'urban_transit' };
  }
  if ([470, 504, 530, 549, 605, 620, 732, 759, 809, 846, 892, 904].includes(classIdx)) {
    return { category: 'detail', tag: 'object_detail' };
  }
  // Clothing/portrait-related ImageNet classes let skin/face baseline decide solo vs group
  return null;
}

let cachedOrtSession: { run: (feeds: Record<string, unknown>) => Promise<Record<string, { data: Float32Array }>>; inputNames: readonly string[]; outputNames: readonly string[] } | null = null;
let cachedOrtModule: typeof import('onnxruntime-web/wasm') | null = null;

async function ensureNeuralSession(modelUrl: string, expectedSha256?: string, allowNetworkFetch = true) {
  if (cachedOrtSession && cachedOrtModule) return { ort: cachedOrtModule, session: cachedOrtSession };

  let resp: Response | undefined;
  if (typeof caches !== 'undefined') {
    resp = await caches.match(modelUrl);
  }
  if (!resp) {
    if (!allowNetworkFetch) {
      throw new Error('Neural model not cached offline and network fetch disabled');
    }
    resp = await fetch(modelUrl);
    if (!resp.ok) throw new Error(`Model fetch failed (${resp.status})`);
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open('instacurate-runtime-v1');
        await cache.put(modelUrl, resp.clone());
      } catch {
        // Cache write best-effort only
      }
    }
  }
  const buf = await resp.arrayBuffer();

  if (expectedSha256) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    if (hex.toLowerCase() !== expectedSha256.toLowerCase()) {
      throw new Error(`Model checksum mismatch: expected ${expectedSha256}, got ${hex}`);
    }
  }

  const ort = await import('onnxruntime-web/wasm');
  ort.env.wasm.wasmPaths = '/ort/';
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(buf, {
    executionProviders: ['wasm'],
  });
  cachedOrtModule = ort;
  cachedOrtSession = session as unknown as typeof cachedOrtSession;
  return { ort, session: cachedOrtSession! };
}

function imageToMobileNetTensor(data: Uint8ClampedArray, w: number, h: number): Float32Array {
  // Resize/center assumption: canvas already rendered at 224x224
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  const plane = w * h;
  const tensor = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const p = i * 4;
    tensor[i] = ((data[p] ?? 0) / 255 - mean[0]!) / std[0]!;
    tensor[plane + i] = ((data[p + 1] ?? 0) / 255 - mean[1]!) / std[1]!;
    tensor[2 * plane + i] = ((data[p + 2] ?? 0) / 255 - mean[2]!) / std[2]!;
  }
  return tensor;
}

self.onmessage = async (event: MessageEvent<AnalyzeWorkerRequest>) => {
  const payload = event.data;
  if (payload.type !== 'analyze_batch') return;

  const analyzedSet = new Set(payload.alreadyAnalyzedIds);
  let neuralReady: Awaited<ReturnType<typeof ensureNeuralSession>> | null = null;
  if (payload.enableNeuralModel && payload.modelUrl) {
    try {
      neuralReady = await ensureNeuralSession(
        payload.modelUrl,
        payload.expectedSha256,
        payload.allowNetworkFetch ?? true
      );
    } catch {
      neuralReady = null;
    }
  }

  const total = payload.assets.length;
  for (let i = 0; i < total; i++) {
    const item = payload.assets[i]!;
    const asset = { ...item.asset };
    const t0 = performance.now();

    try {
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(item.blob, { imageOrientation: 'from-image' });
      } catch {
        bitmap = await createImageBitmap(item.blob);
      }
      asset.width = bitmap.width;
      asset.height = bitmap.height;

      const stage1 = evaluateStage1Metadata(asset, analyzedSet);
      if (stage1.skipAlreadyAnalyzed) {
        bitmap.close();
        self.postMessage({ type: 'progress', processed: i + 1, total } satisfies AnalyzeWorkerMessage);
        continue;
      }

      // Generate compressed display thumbnail (max 360px)
      const thumbScale = Math.min(1, 360 / Math.max(bitmap.width, bitmap.height));
      const tw = Math.max(1, Math.round(bitmap.width * thumbScale));
      const th = Math.max(1, Math.round(bitmap.height * thumbScale));
      const thumbCanvas = new OffscreenCanvas(tw, th);
      const tCtx = thumbCanvas.getContext('2d')!;
      tCtx.drawImage(bitmap, 0, 0, tw, th);
      const thumbBlob = await thumbCanvas.convertToBlob({ type: 'image/webp', quality: 0.78 });

      if (stage1.filter.excluded) {
        bitmap.close();
        const excludedResult: PhotoAnalysisResult = {
          assetId: asset.id,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          processingVersion: 1,
          analyzedAt: Date.now(),
          stage1Excluded: true,
          exclusionReason: stage1.filter.reason,
          userRecovered: false,
          category: 'detail',
          categoryConfidence: 0.4,
          secondaryTags: [stage1.filter.reason ?? 'excluded'],
          dHashHex: '0000000000000000',
          aHashHex: '0000000000000000',
          quality: {
            sharpness: 0,
            blurRisk: 1,
            exposure: 0.5,
            contrast: 0.3,
            highlightClipping: 0,
            shadowClipping: 0,
            colorfulness: 0.3,
            warmth: 0,
            compositionScore: 0.3,
            cropCompatibility: { portrait4x5: 0.5, square1x1: 0.5, landscape191x1: 0.5, bestAspect: '1:1', overall: 0.5 },
            dominantColorsHex: ['#888888'],
          },
          faces: { faceCount: 0, subjectProminence: 0.2 },
          aestheticScore: 0.1,
          modelSource: 'heuristic_baseline',
          inferenceMs: Math.round(performance.now() - t0),
        };
        self.postMessage({
          type: 'item_done',
          assetId: asset.id,
          result: excludedResult,
          thumbnailBlob: thumbBlob,
          updatedWidth: asset.width,
          updatedHeight: asset.height,
          processed: i + 1,
          total,
        } satisfies AnalyzeWorkerMessage);
        continue;
      }

      // Draw 224x224 analysis buffer
      const aSize = 224;
      const aCanvas = new OffscreenCanvas(aSize, aSize);
      const aCtx = aCanvas.getContext('2d')!;
      aCtx.drawImage(bitmap, 0, 0, aSize, aSize);
      bitmap.close();
      const imageData = aCtx.getImageData(0, 0, aSize, aSize);

      let neuralHint: NeuralSignalHint | undefined;
      if (neuralReady) {
        try {
          const inputName = neuralReady.session.inputNames[0] ?? 'input';
          const outputName = neuralReady.session.outputNames[0] ?? 'output';
          const tensorData = imageToMobileNetTensor(imageData.data, aSize, aSize);
          const tensor = new neuralReady.ort.Tensor('float32', tensorData, [1, 3, aSize, aSize]);
          const outputs = await neuralReady.session.run({ [inputName]: tensor });
          const logits = outputs[outputName]?.data;
          if (logits && logits.length >= 1000) {
            let maxIdx = 0;
            let maxVal = -Infinity;
            for (let c = 0; c < 1000; c++) {
              if ((logits[c] ?? -Infinity) > maxVal) {
                maxVal = logits[c]!;
                maxIdx = c;
              }
            }
            const mapped = mapImageNetClassToCategory(maxIdx);
            if (mapped) {
              neuralHint = {
                category: mapped.category,
                categoryConfidence: 0.78,
                secondaryTags: [mapped.tag, 'mobilenet_v3'],
                modelSource: 'mobilenet_v3_int8',
              };
            } else {
              neuralHint = {
                secondaryTags: ['mobilenet_v3'],
                modelSource: 'mobilenet_v3_int8',
              };
            }
          }
        } catch {
          neuralHint = undefined;
        }
      }

      const elapsed = Math.round(performance.now() - t0);
      const result = buildPhotoAnalysisResult(
        asset,
        { width: aSize, height: aSize, data: imageData.data },
        neuralHint,
        elapsed
      );

      self.postMessage({
        type: 'item_done',
        assetId: asset.id,
        result,
        thumbnailBlob: thumbBlob,
        updatedWidth: asset.width,
        updatedHeight: asset.height,
        processed: i + 1,
        total,
      } satisfies AnalyzeWorkerMessage);
    } catch (err) {
      self.postMessage({
        type: 'error',
        assetId: asset.id,
        message: err instanceof Error ? err.message : 'Failed to decode image',
        processed: i + 1,
        total,
      } satisfies AnalyzeWorkerMessage);
    }
  }

  self.postMessage({ type: 'batch_complete', processed: total, total } satisfies AnalyzeWorkerMessage);
};

import type {
  DuplicateCluster,
  PhotoAnalysisResult,
  PhotoAssetReference,
  PhotoEmbedding,
} from '@instacurate/shared-schemas';
import { CURRENT_SCHEMA_VERSION } from '@instacurate/shared-schemas';
import { hammingDistanceHex64 } from './pixelAnalysis.js';

export interface DuplicateDetectionOptions {
  maxHammingDistance: number;
  burstWindowMs: number;
  minEmbeddingCosine: number;
}

const DEFAULT_OPTIONS: DuplicateDetectionOptions = {
  maxHammingDistance: 10,
  burstWindowMs: 4000,
  minEmbeddingCosine: 0.91,
};

export function cosineSimilarityQuantized(a: PhotoEmbedding, b: PhotoEmbedding): number {
  if (a.quantizedVector.length !== b.quantizedVector.length || a.quantizedVector.length === 0) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.quantizedVector.length; i++) {
    const va = a.quantizedVector[i] ?? 0;
    const vb = b.quantizedVector[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Multi-band LSH (4 x 16-bit bands on 64-bit dHash) + burstId/time proximity bucket
 * avoids O(N^2) exhaustive comparisons across 5,000-10,000+ photos.
 */
export function detectDuplicateClusters(
  assets: readonly PhotoAssetReference[],
  analyses: ReadonlyMap<string, PhotoAnalysisResult>,
  embeddings?: ReadonlyMap<string, PhotoEmbedding>,
  options: Partial<DuplicateDetectionOptions> = {}
): DuplicateCluster[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const activeAssets = assets.filter((a) => {
    const res = analyses.get(a.id);
    return res && (!res.stage1Excluded || res.userRecovered);
  });

  if (activeAssets.length < 2) return [];

  const assetMap = new Map(activeAssets.map((a) => [a.id, a]));
  const parent = new Map<string, string>();
  const clusterReason = new Map<string, DuplicateCluster['reason']>();
  const clusterMaxDist = new Map<string, number>();

  for (const a of activeAssets) parent.set(a.id, a.id);

  const find = (id: string): string => {
    let curr = id;
    while (parent.get(curr) !== curr) {
      const p = parent.get(curr) ?? curr;
      parent.set(curr, parent.get(p) ?? p);
      curr = p;
    }
    return curr;
  };

  const union = (aId: string, bId: string, reason: DuplicateCluster['reason'], dist: number) => {
    const ra = find(aId);
    const rb = find(bId);
    if (ra === rb) return;
    parent.set(rb, ra);
    clusterReason.set(ra, reason);
    clusterMaxDist.set(ra, Math.max(clusterMaxDist.get(ra) ?? 0, clusterMaxDist.get(rb) ?? 0, dist));
  };

  // 1. Burst ID grouping
  const burstBuckets = new Map<string, PhotoAssetReference[]>();
  for (const a of activeAssets) {
    if (a.burstId) {
      const list = burstBuckets.get(a.burstId);
      if (list) list.push(a);
      else burstBuckets.set(a.burstId, [a]);
    }
  }
  for (const group of burstBuckets.values()) {
    for (let i = 1; i < group.length; i++) {
      const first = group[0];
      const curr = group[i];
      if (first && curr) union(first.id, curr.id, 'burst_group', 0);
    }
  }

  // 2. Time-sorted sliding window check (bursts taken seconds apart)
  const byTime = [...activeAssets].sort((a, b) => a.createdAt - b.createdAt);
  for (let i = 0; i < byTime.length; i++) {
    const curr = byTime[i];
    if (!curr) continue;
    const currAnalysis = analyses.get(curr.id);
    if (!currAnalysis) continue;
    for (let j = i + 1; j < byTime.length; j++) {
      const next = byTime[j];
      if (!next) break;
      if (next.createdAt - curr.createdAt > opts.burstWindowMs) break;
      const nextAnalysis = analyses.get(next.id);
      if (!nextAnalysis) continue;
      const dist = hammingDistanceHex64(currAnalysis.dHashHex, nextAnalysis.dHashHex);
      if (dist <= opts.maxHammingDistance + 4) {
        union(curr.id, next.id, 'burst_group', dist);
      }
    }
  }

  // 3. 4-band LSH over 64-bit dHash (guarantees finding pairs with Hamming <= 3 without O(N^2),
  // and empirically catches almost all near-duplicates up to Hamming 10)
  const bands: [Map<string, string[]>, Map<string, string[]>, Map<string, string[]>, Map<string, string[]>] = [
    new Map(),
    new Map(),
    new Map(),
    new Map(),
  ];

  for (const a of activeAssets) {
    const res = analyses.get(a.id);
    if (!res || res.dHashHex.length !== 16) continue;
    const candidates = new Set<string>();
    for (let b = 0; b < 4; b++) {
      const bandKey = res.dHashHex.slice(b * 4, (b + 1) * 4);
      const bandMap = bands[b]!;
      const bucket = bandMap.get(bandKey);
      if (bucket) {
        for (const candId of bucket) candidates.add(candId);
        bucket.push(a.id);
      } else {
        bandMap.set(bandKey, [a.id]);
      }
    }

    for (const candId of candidates) {
      if (find(candId) === find(a.id)) continue;
      const candRes = analyses.get(candId);
      const candAsset = assetMap.get(candId);
      if (!candRes || !candAsset) continue;

      const dist = hammingDistanceHex64(res.dHashHex, candRes.dHashHex);
      const aDist = hammingDistanceHex64(res.aHashHex, candRes.aHashHex);
      const timeDeltaMs = Math.abs(a.createdAt - candAsset.createdAt);
      const sameOrientation =
        a.width === 0 || candAsset.width === 0 || (a.width >= a.height) === (candAsset.width >= candAsset.height);

      const sameColorMood =
        Math.abs(res.quality.warmth - candRes.quality.warmth) <= 0.15 &&
        Math.abs(res.quality.exposure - candRes.quality.exposure) <= 0.22 &&
        Math.abs(res.quality.colorfulness - candRes.quality.colorfulness) <= 0.16;

      if (dist === 0 && aDist === 0 && a.fileSizeBytes === candAsset.fileSizeBytes) {
        union(candId, a.id, 'exact_hash', 0);
      } else if (timeDeltaMs <= 120_000 && sameOrientation && sameColorMood && dist <= opts.maxHammingDistance) {
        union(candId, a.id, 'perceptual_hash', dist);
      } else if (sameOrientation && sameColorMood && dist <= 3 && aDist <= 4) {
        union(candId, a.id, 'perceptual_hash', dist);
      } else if (embeddings) {
        const embA = embeddings.get(a.id);
        const embB = embeddings.get(candId);
        if (embA && embB && cosineSimilarityQuantized(embA, embB) >= opts.minEmbeddingCosine) {
          union(candId, a.id, 'embedding_similarity', dist);
        }
      }
    }
  }

  // Group union-find components of size >= 2
  const components = new Map<string, string[]>();
  for (const a of activeAssets) {
    const root = find(a.id);
    const list = components.get(root);
    if (list) list.push(a.id);
    else components.set(root, [a.id]);
  }

  const now = Date.now();
  const clusters: DuplicateCluster[] = [];
  let idx = 0;
  for (const [root, memberIds] of components.entries()) {
    if (memberIds.length < 2) continue;
    // Choose strongest representative by sharpness + aestheticScore + exposure
    const sortedMembers = [...memberIds].sort((idA, idB) => {
      const ra = analyses.get(idA);
      const rb = analyses.get(idB);
      const scoreA = ra ? 0.5 * ra.aestheticScore + 0.35 * ra.quality.sharpness + 0.15 * ra.quality.exposure : 0;
      const scoreB = rb ? 0.5 * rb.aestheticScore + 0.35 * rb.quality.sharpness + 0.15 * rb.quality.exposure : 0;
      return scoreB - scoreA;
    });

    clusters.push({
      clusterId: `dup_${now}_${++idx}`,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      representativeAssetId: sortedMembers[0]!,
      memberAssetIds: sortedMembers,
      reason: clusterReason.get(root) ?? 'perceptual_hash',
      maxDistance: clusterMaxDist.get(root) ?? 0,
      createdAt: now,
    });
  }

  return clusters;
}

import { performance } from 'node:perf_hooks';
import fs from 'node:fs';
import path from 'node:path';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultStyleProfile,
  createDefaultUserPreference,
  type PhotoAnalysisResult,
  type PhotoAssetReference,
  type PhotoCategory,
} from '../../packages/shared-schemas/dist/index.js';
import {
  buildPhotoAnalysisResult,
  detectDuplicateClusters,
  discoverEvents,
  type RgbaImageBuffer,
} from '../../packages/shared-core/dist/index.js';
import { generateMultiDrafts } from '../../packages/draft-generator/dist/index.js';

const COUNTS = [50, 100, 500, 1000, 5000, 10000];
const CATEGORIES: PhotoCategory[] = [
  'solo_portrait',
  'group_photo',
  'landscape',
  'architecture',
  'food',
  'activity',
  'candid_moment',
  'street',
  'detail',
  'night',
  'nature',
];

function makeThumbPool(): RgbaImageBuffer[] {
  const pool: RgbaImageBuffer[] = [];
  const w = 128;
  const h = 128;
  for (let p = 0; p < 24; p++) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        data[idx] = (x * (p + 2) + y) % 256;
        data[idx + 1] = (y * (p + 3) + 40) % 256;
        data[idx + 2] = ((x ^ y) * (p + 1)) % 256;
        data[idx + 3] = 255;
      }
    }
    pool.push({ width: w, height: h, data });
  }
  return pool;
}

function buildDataset(count: number, thumbPool: RgbaImageBuffer[]) {
  const baseTs = Date.UTC(2026, 6, 1, 9, 0, 0);
  const assets: PhotoAssetReference[] = [];
  const thumbs: RgbaImageBuffer[] = [];
  const plantedDupPairs: Array<[string, string]> = [];

  for (let i = 0; i < count; i++) {
    const isDup = i > 0 && i % 10 === 0;
    const thumb = isDup ? thumbs[i - 1]! : thumbPool[i % thumbPool.length]!;
    const ts = isDup ? assets[i - 1]!.createdAt + 1200 : baseTs + i * 25 * 60_000;
    const id = `bench_${count}_${i}`;
    if (isDup) plantedDupPairs.push([assets[i - 1]!.id, id]);

    assets.push({
      id,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      platform: 'web',
      nativeUri: `bench://${id}`,
      fileName: `IMG_${1000 + i}.jpg`,
      mimeType: 'image/jpeg',
      width: 1200,
      height: 1500,
      orientation: 1,
      fileSizeBytes: 640_000,
      createdAt: ts,
      modifiedAt: ts,
      isFavorite: i % 12 === 0,
      albumNames: ['Benchmark'],
      mediaType: 'image',
      accessible: true,
    });
    thumbs.push(thumb);
  }
  return { assets, thumbs, plantedDupPairs };
}

function runSingleScale(count: number, thumbPool: RgbaImageBuffer[]) {
  const { assets, thumbs, plantedDupPairs } = buildDataset(count, thumbPool);
  const analyses = new Map<string, PhotoAnalysisResult>();

  const tAnalyze0 = performance.now();
  for (let i = 0; i < assets.length; i++) {
    const res = buildPhotoAnalysisResult(assets[i]!, thumbs[i]!);
    // Keep realistic category spread
    res.category = CATEGORIES[i % CATEGORIES.length]!;
    analyses.set(assets[i]!.id, res);
  }
  const analyzeMs = performance.now() - tAnalyze0;

  const tDup0 = performance.now();
  const clusters = detectDuplicateClusters(assets, analyses);
  const dupMs = performance.now() - tDup0;

  // Duplicate recall on planted burst duplicates
  const clusterMembership = new Set<string>();
  for (const c of clusters) {
    for (const m of c.memberAssetIds) clusterMembership.add(m);
  }
  let recalled = 0;
  for (const [a, b] of plantedDupPairs) {
    if (clusterMembership.has(a) && clusterMembership.has(b)) recalled++;
  }
  const dupRecall = plantedDupPairs.length > 0 ? recalled / plantedDupPairs.length : 1;

  const tEvt0 = performance.now();
  const events = discoverEvents(assets, analyses);
  const evtMs = performance.now() - tEvt0;

  const profile = createDefaultStyleProfile();
  const pref = createDefaultUserPreference();

  const tDraft0 = performance.now();
  const out = generateMultiDrafts({
    assets,
    analyses,
    clusters,
    styleProfile: profile,
    learnedPreference: pref,
  });
  const draftMs = performance.now() - tDraft0;

  // Cached regeneration timing
  const tRegen0 = performance.now();
  generateMultiDrafts({
    assets,
    analyses,
    clusters,
    styleProfile: { ...profile, photosPerPost: 7 },
    learnedPreference: pref,
  });
  const regenMs = performance.now() - tRegen0;

  const setA = new Set(out.drafts[0]?.photos.map((p) => p.assetId) ?? []);
  const setB = new Set(out.drafts[1]?.photos.map((p) => p.assetId) ?? []);
  const overlapAB = [...setA].filter((x) => setB.has(x)).length;
  const memMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;

  return {
    count,
    analyzeMs: Math.round(analyzeMs * 10) / 10,
    dupMs: Math.round(dupMs * 10) / 10,
    evtMs: Math.round(evtMs * 10) / 10,
    draftMs: Math.round(draftMs * 10) / 10,
    cachedRegenMs: Math.round(regenMs * 10) / 10,
    totalMs: Math.round((analyzeMs + dupMs + evtMs + draftMs) * 10) / 10,
    clustersFound: clusters.length,
    eventsFound: events.length,
    dupRecall: Math.round(dupRecall * 1000) / 1000,
    draftOverlapAB: overlapAB,
    heapUsedMb: memMb,
  };
}

function main() {
  const pool = makeThumbPool();
  const rows = COUNTS.map((c) => runSingleScale(c, pool));
  console.table(rows);

  const outPath = path.resolve(process.cwd(), 'models/benchmarks/ts_benchmark_results.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        measuredAt: new Date().toISOString(),
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        thumbnailSize: '128x128 RGBA synthetic',
        note: 'Excludes image file decode I/O (covered separately in browser/native).',
        results: rows,
      },
      null,
      2
    ) + '\n',
    'utf8'
  );
  console.log(`Saved benchmark results to ${outPath}`);
}

main();

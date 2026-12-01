import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultStyleProfile,
  createDefaultUserPreference,
  type PhotoAnalysisResult,
  type PhotoAssetReference,
  type PhotoCategory,
} from '../../packages/shared-schemas/dist/index.js';
import {
  detectDuplicateClusters,
  discoverEvents,
} from '../../packages/shared-core/dist/index.js';
import { generateMultiDrafts } from '../../packages/draft-generator/dist/index.js';

function mapClass(cls: number): PhotoCategory {
  if (cls >= 923 && cls <= 969) return 'food';
  if (cls >= 970 && cls <= 980) return 'landscape';
  if (cls >= 0 && cls <= 397) return 'nature';
  if (cls >= 400 && cls <= 550) return 'architecture';
  return 'candid_moment';
}

const metaFile = process.argv[2];
if (!metaFile) throw new Error('Missing meta json path');
const items = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as Array<{
  id: string;
  fileName: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  createdAt: number;
  topClass: number;
  sharpness: number;
  exposure: number;
  contrast: number;
  dHashHex: string;
}>;

const assets: PhotoAssetReference[] = [];
const analyses = new Map<string, PhotoAnalysisResult>();

for (const it of items) {
  assets.push({
    id: it.id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    platform: 'web',
    nativeUri: `file://${it.fileName}`,
    fileName: it.fileName,
    mimeType: 'image/jpeg',
    width: it.width,
    height: it.height,
    orientation: 1,
    fileSizeBytes: it.fileSizeBytes,
    createdAt: it.createdAt,
    modifiedAt: it.createdAt,
    isFavorite: false,
    albumNames: ['Real Bench'],
    mediaType: 'image',
    accessible: true,
  });

  analyses.set(it.id, {
    assetId: it.id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    processingVersion: 1,
    analyzedAt: Date.now(),
    stage1Excluded: false,
    userRecovered: false,
    category: mapClass(it.topClass),
    categoryConfidence: 0.78,
    secondaryTags: ['mobilenet_v3'],
    dHashHex: it.dHashHex,
    aHashHex: it.dHashHex,
    quality: {
      sharpness: it.sharpness,
      blurRisk: 1 - it.sharpness,
      exposure: it.exposure,
      contrast: it.contrast,
      highlightClipping: 0.01,
      shadowClipping: 0.01,
      colorfulness: 0.55,
      warmth: 0.05,
      compositionScore: 0.7,
      cropCompatibility: {
        portrait4x5: 0.98,
        square1x1: 0.85,
        landscape191x1: 0.55,
        bestAspect: '4:5',
        overall: 0.98,
      },
      dominantColorsHex: ['#c45a32'],
    },
    faces: { faceCount: 0, subjectProminence: 0.5 },
    aestheticScore: 0.4 * it.exposure + 0.35 * it.contrast + 0.25 * it.sharpness,
    modelSource: 'mobilenet_v3_int8',
    inferenceMs: 5,
  });
}

const tDup0 = performance.now();
const clusters = detectDuplicateClusters(assets, analyses);
const dupMs = performance.now() - tDup0;

const tEvt0 = performance.now();
const events = discoverEvents(assets, analyses);
const eventMs = performance.now() - tEvt0;

const tDraft0 = performance.now();
const draftsOut = generateMultiDrafts({
  assets,
  analyses,
  clusters,
  styleProfile: createDefaultStyleProfile(),
  learnedPreference: createDefaultUserPreference(),
});
const rankAndDraftMs = performance.now() - tDraft0;

const setA = new Set(draftsOut.drafts[0]?.photos.map((p) => p.assetId) ?? []);
const setB = new Set(draftsOut.drafts[1]?.photos.map((p) => p.assetId) ?? []);
const draftOverlapAB = [...setA].filter((x) => setB.has(x)).length;

console.log(
  JSON.stringify({
    dupMs: Math.round(dupMs * 10) / 10,
    eventMs: Math.round(eventMs * 10) / 10,
    rankAndDraftMs: Math.round(rankAndDraftMs * 10) / 10,
    clustersFound: clusters.length,
    eventsFound: events.length,
    draftOverlapAB,
  })
);

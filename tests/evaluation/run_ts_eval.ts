import fs from 'node:fs';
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
  evaluateStage1Metadata,
} from '../../packages/shared-core/dist/index.js';
import {
  applyFeedbackToPreference,
  rankCandidatesForAesthetic,
} from '../../packages/ranking-engine/dist/index.js';
import { generateMultiDrafts } from '../../packages/draft-generator/dist/index.js';

interface EvalItem {
  id: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  gtCategory: string;
  gtQualityTier: 'high' | 'medium' | 'low' | 'exclude';
  dupGroup: string | null;
  tripIdx: number;
  createdAt: number;
  location: { latitude: number; longitude: number } | null;
  rgbaPath: string;
  mobilenetTopClass: number;
}

function mapImageNetClassToCategory(classIdx: number): PhotoCategory | undefined {
  if (classIdx >= 923 && classIdx <= 969) return 'food';
  if (classIdx >= 970 && classIdx <= 980) return 'landscape';
  if (classIdx >= 981 && classIdx <= 998) return 'nature';
  if (classIdx >= 0 && classIdx <= 397) return 'nature';
  if ([409, 410, 425, 449, 460, 483, 497, 498, 536, 538, 663, 668, 698, 706, 718, 762, 833, 858, 900].includes(classIdx)) {
    return 'architecture';
  }
  if ([470, 504, 530, 549, 605, 620, 732, 759, 809, 846, 892, 904].includes(classIdx)) return 'detail';
  return undefined;
}

const useMobileNet = process.argv.includes('--mobilenet');
const items = JSON.parse(fs.readFileSync(process.argv[2]!, 'utf8')) as EvalItem[];
const assets: PhotoAssetReference[] = [];
const analyses = new Map<string, PhotoAnalysisResult>();

for (const it of items) {
  const asset: PhotoAssetReference = {
    id: it.id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    platform: 'web',
    nativeUri: `eval://${it.fileName}`,
    fileName: it.fileName,
    mimeType: it.mimeType,
    width: it.width,
    height: it.height,
    orientation: 1,
    fileSizeBytes: it.fileSizeBytes,
    createdAt: it.createdAt,
    modifiedAt: it.createdAt,
    location: it.location ?? undefined,
    isFavorite: false,
    albumNames: ['Eval'],
    mediaType: 'image',
    accessible: true,
  };
  assets.push(asset);

  const stage1 = evaluateStage1Metadata(asset);
  if (stage1.filter.excluded) {
    analyses.set(asset.id, {
      assetId: asset.id,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      processingVersion: 1,
      analyzedAt: Date.now(),
      stage1Excluded: true,
      exclusionReason: stage1.filter.reason,
      userRecovered: false,
      category: 'detail',
      categoryConfidence: 0.4,
      secondaryTags: [],
      dHashHex: '0000000000000000',
      aHashHex: '0000000000000000',
      quality: {
        sharpness: 0, blurRisk: 1, exposure: 0.5, contrast: 0.3, highlightClipping: 0,
        shadowClipping: 0, colorfulness: 0.3, warmth: 0, compositionScore: 0.3,
        cropCompatibility: { portrait4x5: 0.5, square1x1: 0.5, landscape191x1: 0.5, bestAspect: '1:1', overall: 0.5 },
        dominantColorsHex: ['#888888'],
      },
      faces: { faceCount: 0, subjectProminence: 0.2 },
      aestheticScore: 0.1,
      modelSource: 'heuristic_baseline',
      inferenceMs: 0,
    });
    continue;
  }

  const rawBytes = fs.readFileSync(it.rgbaPath);
  const mappedCat = useMobileNet ? mapImageNetClassToCategory(it.mobilenetTopClass) : undefined;
  const hint = useMobileNet
    ? {
        category: mappedCat,
        categoryConfidence: mappedCat ? 0.78 : undefined,
        secondaryTags: ['mobilenet_v3'],
        modelSource: 'mobilenet_v3_int8' as const,
      }
    : undefined;
  const res = buildPhotoAnalysisResult(asset, { width: 224, height: 224, data: new Uint8ClampedArray(rawBytes) }, hint);
  analyses.set(asset.id, res);
}

const clusters = detectDuplicateClusters(assets, analyses);
const events = discoverEvents(assets, analyses);
const profile = createDefaultStyleProfile();
const pref = createDefaultUserPreference();
const ranked = rankCandidatesForAesthetic(assets, analyses, clusters, 'cinematic_travel', profile, pref);
const draftsOut = generateMultiDrafts({ assets, analyses, clusters, styleProfile: profile, learnedPreference: pref });

// Compute precision/recall metrics
const stage1Correct = items.filter((it) => {
  const excluded = analyses.get(it.id)?.stage1Excluded ?? false;
  return (it.gtQualityTier === 'exclude') === excluded;
}).length;

// Category accuracy (non-excluded items with explicit category gt)
const nonExcl = items.filter((it) => it.gtQualityTier !== 'exclude' && !it.id.startsWith('cc0_'));
const catMatches = nonExcl.filter((it) => analyses.get(it.id)?.category === it.gtCategory);
const catMismatches = nonExcl
  .filter((it) => analyses.get(it.id)?.category !== it.gtCategory)
  .map((it) => ({ id: it.id, gt: it.gtCategory, pred: analyses.get(it.id)?.category }));

// Duplicate clustering precision/recall
const gtGroups = new Map<string, string[]>();
for (const it of items) {
  if (it.dupGroup) {
    const g = gtGroups.get(it.dupGroup) ?? [];
    g.push(it.id);
    gtGroups.set(it.dupGroup, g);
  }
}
const predPairs = new Set<string>();
for (const c of clusters) {
  for (let i = 0; i < c.memberAssetIds.length; i++) {
    for (let j = i + 1; j < c.memberAssetIds.length; j++) {
      const pair = [c.memberAssetIds[i]!, c.memberAssetIds[j]!].sort().join('|');
      predPairs.add(pair);
    }
  }
}
const gtPairs = new Set<string>();
for (const g of gtGroups.values()) {
  for (let i = 0; i < g.length; i++) {
    for (let j = i + 1; j < g.length; j++) {
      gtPairs.add([g[i]!, g[j]!].sort().join('|'));
    }
  }
}
const tp = [...predPairs].filter((p) => gtPairs.has(p)).length;
const dupPrecision = predPairs.size > 0 ? tp / predPairs.size : 1;
const dupRecall = gtPairs.size > 0 ? tp / gtPairs.size : 1;

// Check whether blurred/overexposed/underexposed score lower than high-tier items
const lowTierIds = new Set(items.filter((i) => i.gtQualityTier === 'low').map((i) => i.id));
const top5Ids = ranked.slice(0, 5).map((r) => r.assetId);
const top5HighPrecision = top5Ids.filter((id) => !lowTierIds.has(id)).length / Math.max(1, top5Ids.length);
const closedEyeScore = ranked.find((r) => r.assetId === 'solo_3_closedeyes')?.totalScore ?? null;
const openEyeScore = ranked.find((r) => r.assetId === 'solo_1')?.totalScore ?? null;

// Draft overlap & diversity
const d0 = new Set(draftsOut.drafts[0]?.photos.map((p) => p.assetId) ?? []);
const d1 = new Set(draftsOut.drafts[1]?.photos.map((p) => p.assetId) ?? []);
const d2 = new Set(draftsOut.drafts[2]?.photos.map((p) => p.assetId) ?? []);
const overlapAB = [...d0].filter((x) => d1.has(x)).length;
const overlapAC = [...d0].filter((x) => d2.has(x)).length;

// Preference learning test: boost 'food' & verify food moves up in ranking
let updatedPref = pref;
for (let k = 0; k < 5; k++) {
  updatedPref = applyFeedbackToPreference(updatedPref, {
    feedbackId: `fb_${k}`, schemaVersion: 1, timestamp: Date.now(), action: 'photo_approved', category: 'food',
  });
}
const rankedAfterPref = rankCandidatesForAesthetic(assets, analyses, clusters, 'cinematic_travel', profile, updatedPref);
const foodRankBefore = ranked.findIndex((r) => r.assetId === 'food_1');
const foodRankAfter = rankedAfterPref.findIndex((r) => r.assetId === 'food_1');

console.log(JSON.stringify({
  totalEvaluated: items.length,
  stage1Accuracy: `${stage1Correct}/${items.length}`,
  categoryAccuracy: `${catMatches.length}/${nonExcl.length}`,
  categoryMismatches: catMismatches,
  duplicatePrecision: Math.round(dupPrecision * 1000) / 1000,
  duplicateRecall: Math.round(dupRecall * 1000) / 1000,
  falsePositiveDupPairs: [...predPairs].filter((p) => !gtPairs.has(p)),
  macroEventsDiscovered: events.filter((e) => !e.parentEventId).length,
  top5PrecisionAgainstLowTier: top5HighPrecision,
  top5Ids,
  openEyeVsClosedEyeScore: { openEyeScore, closedEyeScore },
  draftsGenerated: draftsOut.drafts.length,
  draftOverlapAB: overlapAB,
  draftOverlapAC: overlapAC,
  preferenceLearningFoodRank: { before: foodRankBefore, after: foodRankAfter },
}, null, 2));

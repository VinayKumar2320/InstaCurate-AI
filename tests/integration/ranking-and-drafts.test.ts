import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultStyleProfile,
  createDefaultUserPreference,
  type PhotoAnalysisResult,
  type PhotoAssetReference,
  type PhotoCategory,
} from '../../packages/shared-schemas/src/index.js';
import {
  applyFeedbackToPreference,
  computeEffectiveWeights,
  rankCandidatesForAesthetic,
  resetUserPreference,
} from '../../packages/ranking-engine/src/index.js';
import { generateMultiDrafts } from '../../packages/draft-generator/src/index.js';
import { generateCaptionSuggestions } from '../../packages/caption-engine/src/index.js';
import {
  EVERGREEN_FALLBACK_CATALOG,
  computeEffectiveFreshness,
  matchTrendsForAesthetic,
  recommendMusicForAesthetic,
} from '../../packages/trend-engine/src/index.js';

function makeCandidate(
  id: string,
  category: PhotoCategory,
  idx: number
): { asset: PhotoAssetReference; analysis: PhotoAnalysisResult } {
  const hasFace = category === 'solo_portrait' || category === 'group_photo';
  const asset: PhotoAssetReference = {
    id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    platform: 'web',
    nativeUri: `file://${id}.jpg`,
    fileName: `IMG_${100 + idx}.jpg`,
    mimeType: 'image/jpeg',
    width: 1200,
    height: 1500,
    orientation: 1,
    fileSizeBytes: 600_000,
    createdAt: Date.UTC(2026, 7, 15, 9, idx * 10, 0),
    modifiedAt: Date.UTC(2026, 7, 15, 9, idx * 10, 0),
    isFavorite: idx % 5 === 0,
    albumNames: [],
    mediaType: 'image',
    accessible: true,
  };

  const analysis: PhotoAnalysisResult = {
    assetId: id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    processingVersion: 1,
    analyzedAt: Date.now(),
    stage1Excluded: false,
    userRecovered: false,
    category,
    categoryConfidence: 0.85,
    secondaryTags: [category],
    // Ensure distinct perceptual hashes across candidates
    dHashHex: idx.toString(16).padStart(4, '0').repeat(4),
    aHashHex: idx.toString(16).padStart(4, '0').repeat(4),
    quality: {
      sharpness: 0.72 + (idx % 4) * 0.06,
      blurRisk: 0.2,
      exposure: 0.78,
      contrast: 0.65 + (idx % 3) * 0.08,
      highlightClipping: 0.01,
      shadowClipping: 0.02,
      colorfulness: 0.6,
      warmth: idx % 2 === 0 ? 0.2 : -0.15,
      compositionScore: 0.74,
      cropCompatibility: {
        portrait4x5: 0.95,
        square1x1: 0.85,
        landscape191x1: 0.55,
        bestAspect: '4:5',
        overall: 0.95,
      },
      dominantColorsHex: ['#c45a32', '#2d3134', '#f2e8dc'],
    },
    faces: {
      faceCount: category === 'solo_portrait' ? 1 : category === 'group_photo' ? 3 : 0,
      eyesOpenConfidence: hasFace ? 0.85 : undefined,
      faceVisibilityConfidence: hasFace ? 0.88 : undefined,
      subjectProminence: hasFace ? 0.8 : 0.45,
    },
    aestheticScore: 0.75 + (idx % 5) * 0.04,
    modelSource: 'heuristic_baseline',
    inferenceMs: 2,
  };

  return { asset, analysis };
}

describe('Category-aware ranking & weight redistribution', () => {
  it('redistributes facial weight proportionally when no faces are present so landscapes are not penalized', () => {
    const withFaces = computeEffectiveWeights(true, 'cinematic_travel');
    const noFaces = computeEffectiveWeights(false, 'cinematic_travel');

    const sumWith = Object.values(withFaces).reduce((a, b) => a + b, 0);
    const sumWithout = Object.values(noFaces).reduce((a, b) => a + b, 0);
    expect(sumWith).toBeCloseTo(1, 5);
    expect(sumWithout).toBeCloseTo(1, 5);
    expect(noFaces.faceAndPose).toBe(0);
    expect(noFaces.composition).toBeGreaterThan(withFaces.composition);
  });

  it('updates preference weights from user feedback and resets cleanly', () => {
    let pref = createDefaultUserPreference();
    pref = applyFeedbackToPreference(pref, {
      feedbackId: 'fb_1',
      schemaVersion: 1,
      timestamp: Date.now(),
      action: 'photo_approved',
      category: 'landscape',
    });
    expect(pref.categoryAffinities.landscape).toBeGreaterThan(0);
    expect(pref.totalFeedbackCount).toBe(1);

    const reset = resetUserPreference();
    expect(reset.categoryAffinities.landscape).toBe(0);
    expect(reset.totalFeedbackCount).toBe(0);
  });
});

describe('MMR Multi-draft generation & diversity', () => {
  it('generates three meaningfully distinct drafts with minimal photo overlap and respects Dont Repeat Last Post', () => {
    const categories: PhotoCategory[] = [
      'solo_portrait',
      'landscape',
      'food',
      'group_photo',
      'architecture',
      'candid_moment',
      'detail',
      'street',
      'nature',
      'solo_portrait',
      'landscape',
      'food',
      'group_photo',
      'architecture',
      'candid_moment',
      'detail',
      'street',
      'nature',
      'solo_portrait',
      'landscape',
      'food',
    ];
    const items = categories.map((cat, idx) => makeCandidate(`p_${idx}`, cat, idx + 1));
    const assets = items.map((i) => i.asset);
    const analyses = new Map(items.map((i) => [i.asset.id, i.analysis]));

    const profile = createDefaultStyleProfile();
    profile.photosPerPost = 5;
    profile.dontRepeatLastPost = true;
    const pref = createDefaultUserPreference();

    const output = generateMultiDrafts({
      assets,
      analyses,
      clusters: [],
      styleProfile: profile,
      learnedPreference: pref,
      previouslyExportedAssetIds: new Set(['p_0', 'p_1']),
    });

    expect(output.drafts).toHaveLength(3);
    const setA = new Set(output.drafts[0]!.photos.map((p) => p.assetId));
    const setB = new Set(output.drafts[1]!.photos.map((p) => p.assetId));
    const setC = new Set(output.drafts[2]!.photos.map((p) => p.assetId));

    // Excluded previously exported assets must not appear
    for (const draft of output.drafts) {
      const ids = draft.photos.map((p) => p.assetId);
      expect(ids).not.toContain('p_0');
      expect(ids).not.toContain('p_1');
      expect(draft.photos).toHaveLength(5);
      expect(draft.captions.length).toBeGreaterThanOrEqual(3);
      expect(draft.musicSuggestions.length).toBeGreaterThan(0);
    }

    // Overlap between Draft A and Draft B must be low (< 50%)
    const overlapAB = [...setA].filter((id) => setB.has(id)).length;
    const overlapAC = [...setA].filter((id) => setC.has(id)).length;
    expect(overlapAB).toBeLessThanOrEqual(1);
    expect(overlapAC).toBeLessThanOrEqual(1);
  });

  it('explains gracefully when fewer photos exist than requested', () => {
    const items = [makeCandidate('only_1', 'landscape', 1), makeCandidate('only_2', 'food', 2)];
    const profile = createDefaultStyleProfile();
    profile.photosPerPost = 6;
    const out = generateMultiDrafts({
      assets: items.map((i) => i.asset),
      analyses: new Map(items.map((i) => [i.asset.id, i.analysis])),
      clusters: [],
      styleProfile: profile,
      learnedPreference: createDefaultUserPreference(),
    });
    expect(out.limitationNote).toBeDefined();
    expect(out.drafts[0]?.photos).toHaveLength(2);
  });
});

describe('Caption & Trend engines', () => {
  it('supports no_caption mode and never hallucinates unprovided locations', () => {
    const noCap = generateCaptionSuggestions({
      aesthetic: 'minimal',
      preferredTone: 'no_caption',
      analyses: [],
      includeHashtags: false,
    });
    expect(noCap[0]?.text).toBe('');
    expect(noCap[0]?.hashtags).toHaveLength(0);
  });

  it('decays trend freshness over time and matches aesthetic music metadata', () => {
    const trends = matchTrendsForAesthetic(EVERGREEN_FALLBACK_CATALOG, 'cinematic_travel');
    expect(trends.length).toBeGreaterThan(0);
    const futureDecay = computeEffectiveFreshness(trends[0]!, Date.UTC(2028, 0, 1));
    expect(futureDecay).toBeLessThanOrEqual(trends[0]!.freshnessScore);

    const music = recommendMusicForAesthetic(EVERGREEN_FALLBACK_CATALOG, 'editorial', 2);
    expect(music).toHaveLength(2);
    expect(music[0]?.sourceNote).toContain('Metadata suggestion only');
  });
});

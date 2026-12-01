import type {
  AestheticType,
  CarouselDraft,
  CaptionTone,
  DraftPhoto,
  DuplicateCluster,
  EditingPresetId,
  PhotoAnalysisResult,
  PhotoAssetReference,
  PhotoCategory,
  PhotoEmbedding,
  PhotoEvent,
  PlatformLimits,
  UserPreference,
  UserStyleProfile,
} from '@instacurate/shared-schemas';
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_PLATFORM_LIMITS,
  EDITING_PRESETS,
} from '@instacurate/shared-schemas';
import { cosineSimilarityQuantized, hammingDistanceHex64 } from '@instacurate/shared-core';
import { rankCandidatesForAesthetic, type RankedPhotoCandidate } from '@instacurate/ranking-engine';
import { generateCaptionSuggestions } from '@instacurate/caption-engine';
import {
  EVERGREEN_FALLBACK_CATALOG,
  matchTrendsForAesthetic,
  recommendMusicForAesthetic,
  type TrendCatalogPayload,
} from '@instacurate/trend-engine';

export interface GenerateDraftsInput {
  assets: readonly PhotoAssetReference[];
  analyses: ReadonlyMap<string, PhotoAnalysisResult>;
  clusters: readonly DuplicateCluster[];
  embeddings?: ReadonlyMap<string, PhotoEmbedding>;
  event?: PhotoEvent;
  styleProfile: UserStyleProfile;
  learnedPreference: UserPreference;
  trendCatalog?: TrendCatalogPayload;
  previouslyExportedAssetIds?: ReadonlySet<string>;
  recentlyUsedCaptions?: ReadonlySet<string>;
  platformLimits?: PlatformLimits;
  draftCount?: number;
}

export interface GenerateDraftsOutput {
  drafts: CarouselDraft[];
  limitationNote?: string;
}

function mapCategoryToBucket(cat: PhotoCategory): 'solo' | 'group' | 'scenery' {
  if (cat === 'solo_portrait') return 'solo';
  if (cat === 'group_photo' || cat === 'candid_moment') return 'group';
  return 'scenery';
}

function aestheticToPreset(aesthetic: AestheticType): EditingPresetId {
  switch (aesthetic) {
    case 'cinematic_travel':
    case 'travel_lifestyle':
      return 'cinematic';
    case 'vintage_film':
      return 'vintage_film';
    case 'editorial':
    case 'street_photography':
      return 'editorial';
    case 'minimal':
      return 'minimal';
    case 'moody':
      return 'moody';
    case 'bright_colorful':
      return 'warm';
    default:
      return 'natural';
  }
}

function aestheticDisplayTitle(aesthetic: AestheticType, index: number): { title: string; subtitle: string; tone: CaptionTone } {
  switch (aesthetic) {
    case 'cinematic_travel':
      return { title: 'Cinematic Travel Story', subtitle: 'Hero portrait, scenic pacing & warm tones', tone: 'storytelling' };
    case 'casual_photo_dump':
      return { title: 'Casual Photo Dump', subtitle: 'Candid moments, food & relaxed flow', tone: 'casual' };
    case 'editorial':
      return { title: 'Editorial Collection', subtitle: 'Clean framing & crisp visual rhythm', tone: 'short_minimal' };
    case 'vintage_film':
      return { title: 'Vintage Film Roll', subtitle: 'Warm grain & nostalgic pacing', tone: 'poetic' };
    case 'moody':
      return { title: 'Moody Atmospheric Set', subtitle: 'Deep contrast & quiet details', tone: 'poetic' };
    case 'minimal':
      return { title: 'Minimal Visual Diary', subtitle: 'Negative space & cohesive palette', tone: 'lowercase_aesthetic' };
    case 'bright_colorful':
      return { title: 'Sunlit & Vibrant', subtitle: 'Lively color & energetic frames', tone: 'travel' };
    case 'candid_social':
      return { title: 'Candid Social Highlights', subtitle: 'Friends, laughter & unscripted energy', tone: 'funny' };
    case 'street_photography':
      return { title: 'Street & Geometry', subtitle: 'Urban lines & decisive timing', tone: 'witty' };
    default:
      return {
        title: `Curated Set ${String.fromCharCode(65 + index)}`,
        subtitle: 'Balanced aesthetics & variety',
        tone: 'casual',
      };
  }
}

function pairSimilarity(
  aId: string,
  bId: string,
  analyses: ReadonlyMap<string, PhotoAnalysisResult>,
  embeddings?: ReadonlyMap<string, PhotoEmbedding>
): number {
  const a = analyses.get(aId);
  const b = analyses.get(bId);
  if (!a || !b) return 0;

  const hashSim = 1 - hammingDistanceHex64(a.dHashHex, b.dHashHex) / 64;
  const catSim = a.category === b.category ? 0.35 : 0;
  let embSim = 0;
  if (embeddings) {
    const ea = embeddings.get(aId);
    const eb = embeddings.get(bId);
    if (ea && eb) embSim = Math.max(0, cosineSimilarityQuantized(ea, eb));
  }
  return Math.min(1, embeddings?.has(aId) ? 0.45 * embSim + 0.35 * hashSim + catSim * 0.2 : 0.65 * hashSim + catSim);
}

function sequenceCarouselPhotos(
  selected: RankedPhotoCandidate[],
  analyses: ReadonlyMap<string, PhotoAnalysisResult>,
  assetsMap: ReadonlyMap<string, PhotoAssetReference>,
  aesthetic: AestheticType,
  presetId: EditingPresetId,
  stripExifOnExport: boolean
): DraftPhoto[] {
  if (selected.length === 0) return [];

  // Pick strongest cover suitability candidate first
  const byCover = [...selected].sort((a, b) => b.coverSuitabilityScore - a.coverSuitabilityScore);
  const cover = byCover[0]!;
  const rest = selected.filter((s) => s.assetId !== cover.assetId);

  const assignRole = (cand: RankedPhotoCandidate, idx: number, total: number): DraftPhoto['roleInStory'] => {
    if (idx === 0) return 'cover';
    if (idx === total - 1 && total >= 3) return 'closing';
    const cat = analyses.get(cand.assetId)?.category;
    if (cat === 'landscape' || cat === 'architecture' || cat === 'nature') return 'establishing';
    if (cat === 'solo_portrait') return 'solo_highlight';
    if (cat === 'group_photo' || cat === 'candid_moment') return 'social_moment';
    if (cat === 'food' || cat === 'detail') return 'detail';
    return 'wildcard';
  };

  let ordered: RankedPhotoCandidate[];
  if (aesthetic === 'casual_photo_dump' || aesthetic === 'candid_social') {
    // Relaxed chronological / energy mix after natural cover
    ordered = [
      cover,
      ...rest.sort((a, b) => (assetsMap.get(a.assetId)?.createdAt ?? 0) - (assetsMap.get(b.assetId)?.createdAt ?? 0)),
    ];
  } else if (aesthetic === 'editorial' || aesthetic === 'minimal') {
    // Alternate categories so consecutive slides never share the same framing type
    ordered = [cover];
    const pool = [...rest];
    while (pool.length > 0) {
      const prevCat = analyses.get(ordered[ordered.length - 1]!.assetId)?.category;
      const diffIdx = pool.findIndex((c) => analyses.get(c.assetId)?.category !== prevCat);
      const next = pool.splice(diffIdx >= 0 ? diffIdx : 0, 1)[0]!;
      ordered.push(next);
    }
  } else {
    // Cinematic travel story arc: Cover -> Establishing -> Solo -> Social -> Detail -> Closing
    const priorityOf = (c: RankedPhotoCandidate): number => {
      const cat = analyses.get(c.assetId)?.category;
      if (cat === 'landscape' || cat === 'architecture') return 1;
      if (cat === 'solo_portrait') return 2;
      if (cat === 'group_photo' || cat === 'candid_moment') return 3;
      if (cat === 'food' || cat === 'detail' || cat === 'street') return 4;
      return 5;
    };
    ordered = [cover, ...rest.sort((a, b) => priorityOf(a) - priorityOf(b))];
  }

  const baseEdits = { ...EDITING_PRESETS[presetId], stripExifOnExport };

  return ordered.map((cand, idx) => ({
    assetId: cand.assetId,
    orderIndex: idx,
    roleInStory: assignRole(cand, idx, ordered.length),
    score: cand.totalScore,
    selectionReasons: cand.reasons,
    edits: { ...baseEdits },
  }));
}

function chooseThreeDistinctAesthetics(preferred: readonly AestheticType[]): AestheticType[] {
  const defaults: AestheticType[] = ['cinematic_travel', 'casual_photo_dump', 'editorial'];
  const clean = preferred.filter((a) => a !== 'ai_selected');
  const merged = Array.from(new Set([...clean, ...defaults]));
  return merged.slice(0, 3);
}

export function generateMultiDrafts(input: GenerateDraftsInput): GenerateDraftsOutput {
  const limits = input.platformLimits ?? DEFAULT_PLATFORM_LIMITS;
  const targetDraftCount = Math.max(1, Math.min(4, input.draftCount ?? 3));
  const targetPhotosPerDraft = Math.max(
    limits.minCarouselPhotos,
    Math.min(limits.maxCarouselPhotos, input.styleProfile.photosPerPost)
  );

  const eventAssets = input.event
    ? input.assets.filter((a) => input.event!.assetIds.includes(a.id))
    : input.assets;

  const excludedIds = new Set<string>(
    input.styleProfile.dontRepeatLastPost && input.previouslyExportedAssetIds
      ? input.previouslyExportedAssetIds
      : []
  );

  const assetsMap = new Map(eventAssets.map((a) => [a.id, a]));
  const catalog = input.trendCatalog ?? EVERGREEN_FALLBACK_CATALOG;
  const aesthetics = chooseThreeDistinctAesthetics(input.styleProfile.preferredAesthetics).slice(0, targetDraftCount);

  const globallyUsedAssetCounts = new Map<string, number>();
  const drafts: CarouselDraft[] = [];
  const now = Date.now();

  const desiredBuckets = {
    solo: input.styleProfile.soloPercentage / 100,
    group: input.styleProfile.groupPercentage / 100,
    scenery: input.styleProfile.sceneryPercentage / 100,
  };

  for (let dIdx = 0; dIdx < aesthetics.length; dIdx++) {
    const aesthetic = aesthetics[dIdx]!;
    const ranked = rankCandidatesForAesthetic(
      eventAssets,
      input.analyses,
      input.clusters,
      aesthetic,
      input.styleProfile,
      input.learnedPreference,
      excludedIds
    );

    if (ranked.length === 0) continue;

    const k = Math.min(targetPhotosPerDraft, ranked.length);
    const selected: RankedPhotoCandidate[] = [];
    const remaining = [...ranked];
    const bucketCounts = { solo: 0, group: 0, scenery: 0 };

    // MMR selection with category balance + strong cross-draft overlap penalty
    const lambda = 0.68;
    while (selected.length < k && remaining.length > 0) {
      let bestIdx = 0;
      let bestMmr = -Infinity;

      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i]!;
        const cat = input.analyses.get(cand.assetId)?.category ?? 'candid_moment';
        const bucket = mapCategoryToBucket(cat);
        const currentShare = bucketCounts[bucket] / Math.max(1, selected.length);
        const quotaBonus = currentShare < desiredBuckets[bucket] ? 0.12 : -0.04;

        let maxSimToSelected = 0;
        for (const s of selected) {
          const sim = pairSimilarity(cand.assetId, s.assetId, input.analyses, input.embeddings);
          if (sim > maxSimToSelected) maxSimToSelected = sim;
        }

        // Cross-draft diversity: penalize candidates already used in earlier drafts
        const priorUses = globallyUsedAssetCounts.get(cand.assetId) ?? 0;
        const crossDraftPenalty = priorUses > 0 ? 0.55 * priorUses : 0;

        const mmr =
          lambda * (cand.totalScore + quotaBonus) -
          (1 - lambda) * maxSimToSelected -
          crossDraftPenalty;

        if (mmr > bestMmr) {
          bestMmr = mmr;
          bestIdx = i;
        }
      }

      const chosen = remaining.splice(bestIdx, 1)[0]!;
      selected.push(chosen);
      const chosenCat = input.analyses.get(chosen.assetId)?.category ?? 'candid_moment';
      bucketCounts[mapCategoryToBucket(chosenCat)]++;
      globallyUsedAssetCounts.set(chosen.assetId, (globallyUsedAssetCounts.get(chosen.assetId) ?? 0) + 1);
    }

    const presetId = aestheticToPreset(aesthetic);
    const photos = sequenceCarouselPhotos(
      selected,
      input.analyses,
      assetsMap,
      aesthetic,
      presetId,
      true
    );

    const selectedAnalyses = photos
      .map((p) => input.analyses.get(p.assetId))
      .filter((a): a is PhotoAnalysisResult => Boolean(a));

    const meta = aestheticDisplayTitle(aesthetic, dIdx);
    const preferredTone =
      input.styleProfile.preferredCaptionTone === 'no_caption'
        ? 'no_caption'
        : dIdx === 0
          ? input.styleProfile.preferredCaptionTone
          : meta.tone;

    const captions = generateCaptionSuggestions({
      aesthetic,
      preferredTone,
      analyses: selectedAnalyses,
      event: input.event,
      includeHashtags: input.styleProfile.includeHashtags,
      maxHashtags: limits.maxRecommendedHashtags,
      recentlyUsedCaptions: input.recentlyUsedCaptions,
    });

    const matchedTrends = matchTrendsForAesthetic(catalog, aesthetic);
    const musicSuggestions = input.styleProfile.includeMusicSuggestions
      ? recommendMusicForAesthetic(catalog, aesthetic, 3)
      : [];

    drafts.push({
      draftId: `draft_${now}_${dIdx + 1}_${aesthetic}`,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      eventId: input.event?.eventId,
      title: meta.title,
      subtitle: meta.subtitle,
      aesthetic,
      photos,
      coverAssetId: photos[0]?.assetId ?? '',
      editingPreset: presetId,
      captions,
      selectedCaptionId: captions[0]?.id ?? '',
      musicSuggestions,
      creativeDirection:
        matchedTrends[0]?.description ??
        `Ordered using ${meta.title} storytelling with MMR visual diversity.`,
      trendId: matchedTrends[0]?.trendId,
      createdAt: now,
      updatedAt: now,
      approvalStatus: 'draft',
    });
  }

  let limitationNote: string | undefined;
  if (drafts.length === 0) {
    limitationNote = 'No eligible non-excluded photographs were available to generate drafts.';
  } else if (drafts[0] && drafts[0].photos.length < targetPhotosPerDraft) {
    limitationNote = `Only ${drafts[0].photos.length} unique candidate photos were available (requested ${targetPhotosPerDraft} per draft). Add more photos or recover excluded candidates if desired.`;
  }

  return { drafts, limitationNote };
}

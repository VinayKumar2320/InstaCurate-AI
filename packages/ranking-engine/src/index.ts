import type {
  AestheticType,
  DuplicateCluster,
  FeedbackEvent,
  PhotoAnalysisResult,
  PhotoAssetReference,
  PhotoCategory,
  UserPreference,
  UserStyleProfile,
} from '@instacurate/shared-schemas';
import { createDefaultUserPreference } from '@instacurate/shared-schemas';

export interface ScoringBreakdown {
  aesthetics: number;
  faceAndPose: number | null;
  composition: number;
  sharpness: number;
  lighting: number;
  personalPreference: number;
  uniqueness: number;
  cropCompatibility: number;
}

export interface RankedPhotoCandidate {
  assetId: string;
  totalScore: number;
  coverSuitabilityScore: number;
  breakdown: ScoringBreakdown;
  appliedWeights: Record<keyof ScoringBreakdown, number>;
  reasons: string[];
  isBurstBest: boolean;
}

export const BASE_RANKING_WEIGHTS: Record<keyof ScoringBreakdown, number> = {
  aesthetics: 0.2,
  faceAndPose: 0.2,
  composition: 0.15,
  sharpness: 0.15,
  lighting: 0.1,
  personalPreference: 0.1,
  uniqueness: 0.05,
  cropCompatibility: 0.05,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function clampBias(v: number): number {
  return Math.max(-0.35, Math.min(0.35, v));
}

/**
 * Redistributes weights proportionally whenever an optional signal (like faceAndPose) is null.
 */
export function computeEffectiveWeights(
  hasFaceSignal: boolean,
  aesthetic: AestheticType
): Record<keyof ScoringBreakdown, number> {
  const weights: Record<keyof ScoringBreakdown, number> = { ...BASE_RANKING_WEIGHTS };

  if (aesthetic === 'cinematic_travel' || aesthetic === 'moody') {
    weights.lighting += 0.04;
    weights.aesthetics += 0.03;
    weights.cropCompatibility -= 0.02;
    weights.sharpness -= 0.05;
  } else if (aesthetic === 'casual_photo_dump' || aesthetic === 'candid_social') {
    weights.uniqueness += 0.05;
    weights.sharpness -= 0.05;
  } else if (aesthetic === 'editorial' || aesthetic === 'minimal') {
    weights.composition += 0.04;
    weights.cropCompatibility += 0.02;
    weights.lighting -= 0.03;
    weights.uniqueness -= 0.03;
  }

  if (!hasFaceSignal) {
    const faceWeight = weights.faceAndPose;
    weights.faceAndPose = 0;
    const activeSum = Object.values(weights).reduce((s, w) => s + w, 0);
    for (const key of Object.keys(weights) as Array<keyof ScoringBreakdown>) {
      if (key !== 'faceAndPose' && activeSum > 0) {
        weights[key] = weights[key] + (weights[key] / activeSum) * faceWeight;
      }
    }
  } else {
    const total = Object.values(weights).reduce((s, w) => s + w, 0);
    for (const key of Object.keys(weights) as Array<keyof ScoringBreakdown>) {
      weights[key] = weights[key] / total;
    }
  }

  return weights;
}

function computeAestheticAffinity(analysis: PhotoAnalysisResult, aesthetic: AestheticType): number {
  const q = analysis.quality;
  switch (aesthetic) {
    case 'cinematic_travel':
      return clamp01(0.45 * analysis.aestheticScore + 0.3 * q.contrast + 0.25 * (0.5 + q.warmth * 0.5));
    case 'moody':
      return clamp01(0.4 * q.contrast + 0.35 * (1 - q.exposure * 0.4) + 0.25 * analysis.aestheticScore);
    case 'bright_colorful':
      return clamp01(0.4 * q.colorfulness + 0.35 * q.exposure + 0.25 * analysis.aestheticScore);
    case 'minimal':
      return clamp01(0.45 * q.compositionScore + 0.3 * (1 - q.colorfulness * 0.4) + 0.25 * q.exposure);
    case 'vintage_film':
      return clamp01(0.4 * (0.5 + q.warmth * 0.5) + 0.35 * analysis.aestheticScore + 0.25 * q.compositionScore);
    case 'casual_photo_dump':
    case 'candid_social':
      return clamp01(
        0.5 * analysis.aestheticScore +
          0.3 * (analysis.category === 'candid_moment' || analysis.category === 'food' || analysis.category === 'group_photo' ? 0.9 : 0.6) +
          0.2 * q.colorfulness
      );
    case 'editorial':
    case 'street_photography':
      return clamp01(0.45 * q.compositionScore + 0.3 * q.contrast + 0.25 * q.sharpness);
    default:
      return analysis.aestheticScore;
  }
}

export function scorePhotoForAesthetic(
  asset: PhotoAssetReference,
  analysis: PhotoAnalysisResult,
  aesthetic: AestheticType,
  styleProfile: UserStyleProfile,
  learnedPref: UserPreference,
  burstBestIds: ReadonlySet<string>,
  uniquenessScore = 0.75
): RankedPhotoCandidate {
  const q = analysis.quality;
  const hasFaces = analysis.faces.faceCount > 0;
  const faceAndPose = hasFaces
    ? clamp01(
        0.4 * (analysis.faces.eyesOpenConfidence ?? 0.75) +
          0.35 * (analysis.faces.faceVisibilityConfidence ?? 0.75) +
          0.25 * analysis.faces.subjectProminence
      )
    : null;

  const lighting = clamp01(
    0.55 * q.exposure +
      0.3 * q.contrast -
      0.35 * q.highlightClipping -
      0.25 * q.shadowClipping +
      0.15
  );

  // Personal preference combines profile settings + bounded online learned biases
  let personalPref = 0.55;
  if (asset.isFavorite) personalPref += 0.2;
  if (analysis.faces.matchedUserReference) personalPref += 0.15;
  if (styleProfile.preferredColorPalette === 'warm' && q.warmth > 0.08) personalPref += 0.08;
  if (styleProfile.preferredColorPalette === 'cool' && q.warmth < -0.08) personalPref += 0.08;

  if (styleProfile.personalizationEnabled) {
    personalPref += (learnedPref.categoryAffinities[analysis.category] ?? 0) * 1.4;
    personalPref += learnedPref.warmthPreferenceBias * q.warmth * 0.45;
    personalPref += learnedPref.contrastPreferenceBias * (q.contrast - 0.5) * 0.45;
  }
  personalPref = clamp01(personalPref);

  const aestheticComponent = computeAestheticAffinity(analysis, aesthetic);
  // Tolerate gentle film/motion character in photo dump / vintage film modes
  const effectiveSharpness =
    aesthetic === 'casual_photo_dump' || aesthetic === 'vintage_film'
      ? clamp01(q.sharpness * 0.8 + 0.2)
      : q.sharpness;

  const breakdown: ScoringBreakdown = {
    aesthetics: aestheticComponent,
    faceAndPose,
    composition: q.compositionScore,
    sharpness: effectiveSharpness,
    lighting,
    personalPreference: personalPref,
    uniqueness: clamp01(uniquenessScore),
    cropCompatibility: q.cropCompatibility.overall,
  };

  const weights = computeEffectiveWeights(faceAndPose !== null, aesthetic);
  const totalScore = clamp01(
    weights.aesthetics * breakdown.aesthetics +
      weights.faceAndPose * (breakdown.faceAndPose ?? 0) +
      weights.composition * breakdown.composition +
      weights.sharpness * breakdown.sharpness +
      weights.lighting * breakdown.lighting +
      weights.personalPreference * breakdown.personalPreference +
      weights.uniqueness * breakdown.uniqueness +
      weights.cropCompatibility * breakdown.cropCompatibility
  );

  // Cover suitability prioritizes crisp framing, crop fit (4:5), and user cover preference
  let coverBonus = 0;
  if (styleProfile.preferredCoverStyle === 'solo_portrait' && analysis.category === 'solo_portrait') coverBonus += 0.12;
  if (styleProfile.preferredCoverStyle === 'scenic' && (analysis.category === 'landscape' || analysis.category === 'architecture')) coverBonus += 0.12;
  if (styleProfile.preferredCoverStyle === 'candid' && analysis.category === 'candid_moment') coverBonus += 0.1;
  const coverSuitabilityScore = clamp01(
    0.55 * totalScore + 0.2 * q.cropCompatibility.portrait4x5 + 0.15 * q.compositionScore + coverBonus
  );

  const isBurstBest = burstBestIds.has(asset.id);
  const reasons: string[] = [];
  if (isBurstBest) reasons.push('Strongest photograph from a burst');
  if (lighting >= 0.72 && q.compositionScore >= 0.65) reasons.push('Natural lighting and balanced framing');
  if (aestheticComponent >= 0.7) reasons.push(`Matches ${aesthetic.replace(/_/g, ' ')} aesthetic`);
  if (asset.isFavorite) reasons.push('Starred as a favorite in your library');
  if (analysis.faces.matchedUserReference) reasons.push('Features you clearly in frame');
  if (coverSuitabilityScore >= 0.78) reasons.push('Strong cover-image candidate');
  if (reasons.length === 0) reasons.push('Adds visual variety to the carousel');

  return {
    assetId: asset.id,
    totalScore,
    coverSuitabilityScore,
    breakdown,
    appliedWeights: weights,
    reasons,
    isBurstBest,
  };
}

export function rankCandidatesForAesthetic(
  assets: readonly PhotoAssetReference[],
  analyses: ReadonlyMap<string, PhotoAnalysisResult>,
  clusters: readonly DuplicateCluster[],
  aesthetic: AestheticType,
  styleProfile: UserStyleProfile,
  learnedPref: UserPreference,
  excludedAssetIds?: ReadonlySet<string>
): RankedPhotoCandidate[] {
  const burstBestIds = new Set<string>(clusters.map((c) => c.representativeAssetId));
  const nonBestDuplicateIds = new Set<string>();
  for (const cluster of clusters) {
    for (const id of cluster.memberAssetIds) {
      if (id !== cluster.representativeAssetId) nonBestDuplicateIds.add(id);
    }
  }

  // Category frequency gives higher uniqueness to underrepresented categories in the set
  const categoryCounts = new Map<PhotoCategory, number>();
  let activeCount = 0;
  for (const a of assets) {
    const res = analyses.get(a.id);
    if (!res || (res.stage1Excluded && !res.userRecovered) || nonBestDuplicateIds.has(a.id)) continue;
    categoryCounts.set(res.category, (categoryCounts.get(res.category) ?? 0) + 1);
    activeCount++;
  }

  const ranked: RankedPhotoCandidate[] = [];
  for (const asset of assets) {
    if (excludedAssetIds?.has(asset.id)) continue;
    if (nonBestDuplicateIds.has(asset.id)) continue;
    const analysis = analyses.get(asset.id);
    if (!analysis || (analysis.stage1Excluded && !analysis.userRecovered)) continue;

    const freq = (categoryCounts.get(analysis.category) ?? 1) / Math.max(1, activeCount);
    const uniqueness = clamp01(1 - freq * 0.65);
    ranked.push(
      scorePhotoForAesthetic(asset, analysis, aesthetic, styleProfile, learnedPref, burstBestIds, uniqueness)
    );
  }

  return ranked.sort((a, b) => b.totalScore - a.totalScore);
}

export function applyFeedbackToPreference(
  current: UserPreference,
  event: FeedbackEvent,
  enabled = true
): UserPreference {
  if (!enabled) return current;
  const lr = 0.04;
  const next: UserPreference = {
    ...current,
    categoryAffinities: { ...current.categoryAffinities },
    aestheticAffinities: { ...current.aestheticAffinities },
    captionToneAffinities: { ...current.captionToneAffinities },
    totalFeedbackCount: current.totalFeedbackCount + 1,
    updatedAt: Date.now(),
  };

  if (event.category) {
    const prev = next.categoryAffinities[event.category] ?? 0;
    const delta =
      event.action === 'photo_approved' || event.action === 'photo_added' || event.action === 'cover_changed'
        ? lr
        : event.action === 'photo_removed'
          ? -lr * 1.25
          : 0;
    next.categoryAffinities[event.category] = clampBias(prev + delta);
  }

  if (event.aesthetic) {
    const prev = next.aestheticAffinities[event.aesthetic] ?? 0;
    const delta =
      event.action === 'draft_approved' || event.action === 'aesthetic_selected' || event.action === 'published_confirmed'
        ? lr * 1.5
        : event.action === 'draft_rejected'
          ? -lr * 1.2
          : 0;
    next.aestheticAffinities[event.aesthetic] = clampBias(prev + delta);
  }

  if (event.captionTone && event.action === 'caption_selected') {
    const prev = next.captionToneAffinities[event.captionTone] ?? 0;
    next.captionToneAffinities[event.captionTone] = clampBias(prev + lr);
  }

  if (typeof event.warmthDelta === 'number') {
    next.warmthPreferenceBias = clampBias(next.warmthPreferenceBias + event.warmthDelta * 0.08);
  }
  if (typeof event.contrastDelta === 'number') {
    next.contrastPreferenceBias = clampBias(next.contrastPreferenceBias + event.contrastDelta * 0.08);
  }

  return next;
}

export function resetUserPreference(): UserPreference {
  return createDefaultUserPreference();
}

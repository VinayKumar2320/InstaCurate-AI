export const CURRENT_SCHEMA_VERSION = 1;

export type PlatformId = 'web' | 'android' | 'ios';

export type AestheticType =
  | 'cinematic_travel'
  | 'casual_photo_dump'
  | 'editorial'
  | 'minimal'
  | 'vintage_film'
  | 'moody'
  | 'bright_colorful'
  | 'travel_lifestyle'
  | 'candid_social'
  | 'street_photography'
  | 'trend_inspired'
  | 'ai_selected';

export type PhotoCategory =
  | 'solo_portrait'
  | 'group_photo'
  | 'landscape'
  | 'architecture'
  | 'food'
  | 'activity'
  | 'candid_moment'
  | 'street'
  | 'detail'
  | 'night'
  | 'nature';

export type CaptionTone =
  | 'short_minimal'
  | 'funny'
  | 'casual'
  | 'poetic'
  | 'witty'
  | 'storytelling'
  | 'travel'
  | 'lowercase_aesthetic'
  | 'no_caption';

export type EditingPresetId =
  | 'natural'
  | 'cinematic'
  | 'vintage_film'
  | 'editorial'
  | 'minimal'
  | 'warm'
  | 'cool'
  | 'moody';

export type ProcessingMode =
  | 'automatic'
  | 'fast'
  | 'battery_saver'
  | 'charging_only'
  | 'manual';

export type EventCategory =
  | 'multi_day_vacation'
  | 'weekend_trip'
  | 'birthday_party'
  | 'restaurant'
  | 'concert'
  | 'group_outing'
  | 'celebration'
  | 'solo_photoshoot'
  | 'everyday_moment';

export type PublishingLifecycleState =
  | 'draft'
  | 'approved'
  | 'exported'
  | 'handed_off'
  | 'published_confirmed';

export interface GeoCoordinate {
  latitude: number;
  longitude: number;
}

export interface PhotoAssetReference {
  id: string;
  schemaVersion: number;
  platform: PlatformId;
  /** Platform-native identifier (File handle key/name+size+mtime on web, MediaStore URI on Android, PHAsset localIdentifier on iOS) */
  nativeUri: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  orientation: number;
  fileSizeBytes: number;
  createdAt: number;
  modifiedAt: number;
  location?: GeoCoordinate;
  isFavorite: boolean;
  albumNames: string[];
  burstId?: string;
  mediaType: 'image' | 'video' | 'unsupported';
  isCloudPlaceholder?: boolean;
  accessible: boolean;
}

export interface QualityMetrics {
  sharpness: number;
  blurRisk: number;
  exposure: number;
  contrast: number;
  highlightClipping: number;
  shadowClipping: number;
  colorfulness: number;
  warmth: number;
  compositionScore: number;
  cropCompatibility: {
    portrait4x5: number;
    square1x1: number;
    landscape191x1: number;
    bestAspect: '4:5' | '1:1' | '1.91:1';
    overall: number;
  };
  dominantColorsHex: string[];
}

export interface FaceAnalysisSummary {
  faceCount: number;
  eyesOpenConfidence?: number;
  faceVisibilityConfidence?: number;
  subjectProminence: number;
  poseStabilityConfidence?: number;
  matchedUserReference?: boolean;
}

export interface PhotoAnalysisResult {
  assetId: string;
  schemaVersion: number;
  processingVersion: number;
  analyzedAt: number;
  stage1Excluded: boolean;
  exclusionReason?: 'screenshot' | 'too_small' | 'document_like' | 'unsupported_media' | 'burst_duplicate' | 'user_excluded';
  userRecovered: boolean;
  category: PhotoCategory;
  categoryConfidence: number;
  secondaryTags: string[];
  dHashHex: string;
  aHashHex: string;
  quality: QualityMetrics;
  faces: FaceAnalysisSummary;
  aestheticScore: number;
  modelSource: 'heuristic_baseline' | 'mobilenet_v3_int8' | 'apple_vision' | 'litert';
  inferenceMs: number;
}

export interface PhotoEmbedding {
  assetId: string;
  schemaVersion: number;
  modelId: string;
  dimensions: number;
  /** Quantized int8 vector (-127..127) stored compactly as base64 or number array */
  quantizedVector: number[];
  scale: number;
  createdAt: number;
}

export interface DuplicateCluster {
  clusterId: string;
  schemaVersion: number;
  representativeAssetId: string;
  memberAssetIds: string[];
  reason: 'exact_hash' | 'perceptual_hash' | 'burst_group' | 'embedding_similarity';
  maxDistance: number;
  createdAt: number;
}

export interface PhotoEvent {
  eventId: string;
  schemaVersion: number;
  title: string;
  category: EventCategory;
  startTime: number;
  endTime: number;
  assetIds: string[];
  coverAssetId?: string;
  parentEventId?: string;
  childEventIds: string[];
  /** Present only when real GPS metadata exists; never fabricated */
  centroidLocation?: GeoCoordinate;
  locationLabel?: string;
  confidence: number;
  isUserEdited: boolean;
  isExcluded: boolean;
}

export interface UserStyleProfile {
  profileId: string;
  schemaVersion: number;
  preferredAesthetics: AestheticType[];
  photosPerPost: number;
  soloPercentage: number;
  groupPercentage: number;
  sceneryPercentage: number;
  preferredCoverStyle: 'solo_portrait' | 'scenic' | 'candid' | 'auto';
  editingIntensity: 'none' | 'subtle' | 'balanced' | 'bold';
  preferredColorPalette: 'warm' | 'cool' | 'neutral' | 'vibrant' | 'film';
  preferredCaptionTone: CaptionTone;
  includeMusicSuggestions: boolean;
  includeHashtags: boolean;
  postingFrequency: 'daily' | 'few_per_week' | 'weekly' | 'trips_only';
  dontRepeatLastPost: boolean;
  personalizationEnabled: boolean;
  updatedAt: number;
}

export interface UserPreference {
  schemaVersion: number;
  /** Adaptive additive weights learned from feedback (-0.35 .. +0.35) */
  categoryAffinities: Record<PhotoCategory, number>;
  aestheticAffinities: Record<AestheticType, number>;
  captionToneAffinities: Record<CaptionTone, number>;
  warmthPreferenceBias: number;
  contrastPreferenceBias: number;
  closeupVsFullbodyBias: number;
  totalFeedbackCount: number;
  updatedAt: number;
}

export interface EditingParameters {
  presetId: EditingPresetId;
  exposure: number;
  contrast: number;
  saturation: number;
  highlights: number;
  shadows: number;
  temperature: number;
  tint: number;
  sharpness: number;
  grain: number;
  vignette: number;
  rotationDeg: number;
  cropAspect: 'original' | '4:5' | '1:1' | '1.91:1';
  stripExifOnExport: boolean;
}

export interface DraftPhoto {
  assetId: string;
  orderIndex: number;
  roleInStory: 'cover' | 'establishing' | 'solo_highlight' | 'social_moment' | 'detail' | 'closing' | 'wildcard';
  score: number;
  selectionReasons: string[];
  edits: EditingParameters;
}

export interface CaptionSuggestion {
  id: string;
  tone: CaptionTone;
  text: string;
  hashtags: string[];
  confidence: number;
}

export interface MusicSuggestion {
  id: string;
  title: string;
  artist: string;
  mood: string;
  bpmRange: string;
  compatibleAesthetics: AestheticType[];
  sourceNote: string;
  verifiedTrendId?: string;
}

export interface CarouselDraft {
  draftId: string;
  schemaVersion: number;
  eventId?: string;
  title: string;
  subtitle: string;
  aesthetic: AestheticType;
  photos: DraftPhoto[];
  coverAssetId: string;
  editingPreset: EditingPresetId;
  captions: CaptionSuggestion[];
  selectedCaptionId: string;
  customCaptionText?: string;
  musicSuggestions: MusicSuggestion[];
  creativeDirection: string;
  trendId?: string;
  createdAt: number;
  updatedAt: number;
  approvalStatus: PublishingLifecycleState;
}

export interface TrendRecord {
  trendId: string;
  name: string;
  category: 'aesthetic' | 'storytelling' | 'editing' | 'audio_vibe';
  description: string;
  sourceUrl: string;
  isVerifiedRecent: boolean;
  observationDate: string;
  lastVerificationDate: string;
  confidence: number;
  freshnessScore: number;
  compatibleAesthetics: AestheticType[];
  suggestedCarouselStructure: string[];
  editingCharacteristics: string;
  captionCharacteristics: string;
  musicReferences: Array<{ title: string; artist: string; mood: string }>;
}

export interface FeedbackEvent {
  feedbackId: string;
  schemaVersion: number;
  timestamp: number;
  action:
    | 'photo_approved'
    | 'photo_removed'
    | 'photo_added'
    | 'cover_changed'
    | 'draft_approved'
    | 'draft_rejected'
    | 'aesthetic_selected'
    | 'caption_selected'
    | 'edit_adjusted'
    | 'published_confirmed';
  assetId?: string;
  draftId?: string;
  category?: PhotoCategory;
  aesthetic?: AestheticType;
  captionTone?: CaptionTone;
  warmthDelta?: number;
  contrastDelta?: number;
}

export interface ExportRecord {
  exportId: string;
  schemaVersion: number;
  draftId: string;
  collectionName: 'Next Insta Post';
  exportedAssetIds: string[];
  orderedFilenames: string[];
  captionCopied: boolean;
  exifStripped: boolean;
  exportedAt: number;
  targetPlatform: PlatformId;
}

export interface PublishingStatus {
  draftId: string;
  schemaVersion: number;
  state: PublishingLifecycleState;
  exportedAt?: number;
  handedOffAt?: number;
  confirmedPublishedAt?: number;
  exportedAssetIds: string[];
}

export interface AnalysisJob {
  jobId: string;
  schemaVersion: number;
  type:
    | 'library_index'
    | 'event_discovery'
    | 'thumbnail_generation'
    | 'duplicate_detection'
    | 'quality_assessment'
    | 'embedding_generation'
    | 'draft_generation'
    | 'trend_refresh'
    | 'cache_cleanup'
    | 'notification_prep';
  priority: number;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  totalItems: number;
  processedItems: number;
  checkpointCursor?: string;
  retryCount: number;
  idempotencyKey: string;
  requiresCharging: boolean;
  requiresIdle: boolean;
  requiresNetwork: boolean;
  createdAt: number;
  updatedAt: number;
  errorMessage?: string;
}

export interface ModelRegistryEntry {
  modelId: string;
  name: string;
  version: string;
  license: string;
  source: string;
  downloadSizeBytes: number;
  installedSizeBytes: number;
  sha256: string;
  inputWidth: number;
  inputHeight: number;
  embeddingDimensions: number;
  supportedPlatforms: PlatformId[];
  downloadUrl?: string;
  benchmarkSummary: string;
}

export interface CacheEntry {
  key: string;
  schemaVersion: number;
  kind: 'thumbnail' | 'embedding' | 'export_derivative' | 'model_weight';
  sizeBytes: number;
  lastAccessedAt: number;
  createdAt: number;
  pinned: boolean;
}

export interface PlatformLimits {
  maxCarouselPhotos: number;
  minCarouselPhotos: number;
  maxCaptionLength: number;
  maxRecommendedHashtags: number;
}

export const DEFAULT_PLATFORM_LIMITS: PlatformLimits = {
  maxCarouselPhotos: 20,
  minCarouselPhotos: 1,
  maxCaptionLength: 2200,
  maxRecommendedHashtags: 8,
};

export const ALL_AESTHETICS: AestheticType[] = [
  'cinematic_travel',
  'casual_photo_dump',
  'editorial',
  'minimal',
  'vintage_film',
  'moody',
  'bright_colorful',
  'travel_lifestyle',
  'candid_social',
  'street_photography',
  'trend_inspired',
  'ai_selected',
];

export const ALL_PHOTO_CATEGORIES: PhotoCategory[] = [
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

export const ALL_CAPTION_TONES: CaptionTone[] = [
  'short_minimal',
  'funny',
  'casual',
  'poetic',
  'witty',
  'storytelling',
  'travel',
  'lowercase_aesthetic',
  'no_caption',
];

export const EDITING_PRESETS: Record<EditingPresetId, EditingParameters> = {
  natural: {
    presetId: 'natural',
    exposure: 0,
    contrast: 0,
    saturation: 0,
    highlights: 0,
    shadows: 0,
    temperature: 0,
    tint: 0,
    sharpness: 0.08,
    grain: 0,
    vignette: 0,
    rotationDeg: 0,
    cropAspect: 'original',
    stripExifOnExport: true,
  },
  cinematic: {
    presetId: 'cinematic',
    exposure: -0.05,
    contrast: 0.16,
    saturation: -0.06,
    highlights: -0.18,
    shadows: 0.12,
    temperature: 0.08,
    tint: -0.03,
    sharpness: 0.15,
    grain: 0.12,
    vignette: 0.18,
    rotationDeg: 0,
    cropAspect: '4:5',
    stripExifOnExport: true,
  },
  vintage_film: {
    presetId: 'vintage_film',
    exposure: 0.04,
    contrast: 0.08,
    saturation: -0.12,
    highlights: -0.12,
    shadows: 0.18,
    temperature: 0.14,
    tint: 0.04,
    sharpness: 0.05,
    grain: 0.28,
    vignette: 0.14,
    rotationDeg: 0,
    cropAspect: '4:5',
    stripExifOnExport: true,
  },
  editorial: {
    presetId: 'editorial',
    exposure: 0.03,
    contrast: 0.14,
    saturation: -0.1,
    highlights: -0.08,
    shadows: 0.06,
    temperature: -0.04,
    tint: 0,
    sharpness: 0.22,
    grain: 0.04,
    vignette: 0.06,
    rotationDeg: 0,
    cropAspect: '4:5',
    stripExifOnExport: true,
  },
  minimal: {
    presetId: 'minimal',
    exposure: 0.06,
    contrast: 0.05,
    saturation: -0.18,
    highlights: -0.05,
    shadows: 0.1,
    temperature: -0.02,
    tint: 0,
    sharpness: 0.12,
    grain: 0,
    vignette: 0,
    rotationDeg: 0,
    cropAspect: '1:1',
    stripExifOnExport: true,
  },
  warm: {
    presetId: 'warm',
    exposure: 0.04,
    contrast: 0.08,
    saturation: 0.1,
    highlights: -0.06,
    shadows: 0.08,
    temperature: 0.2,
    tint: 0.02,
    sharpness: 0.1,
    grain: 0.04,
    vignette: 0.05,
    rotationDeg: 0,
    cropAspect: '4:5',
    stripExifOnExport: true,
  },
  cool: {
    presetId: 'cool',
    exposure: 0.02,
    contrast: 0.1,
    saturation: 0.04,
    highlights: -0.05,
    shadows: 0.05,
    temperature: -0.18,
    tint: -0.04,
    sharpness: 0.12,
    grain: 0.03,
    vignette: 0.08,
    rotationDeg: 0,
    cropAspect: '4:5',
    stripExifOnExport: true,
  },
  moody: {
    presetId: 'moody',
    exposure: -0.14,
    contrast: 0.22,
    saturation: -0.16,
    highlights: -0.22,
    shadows: -0.06,
    temperature: -0.06,
    tint: -0.02,
    sharpness: 0.14,
    grain: 0.16,
    vignette: 0.26,
    rotationDeg: 0,
    cropAspect: '4:5',
    stripExifOnExport: true,
  },
};

export function createDefaultStyleProfile(): UserStyleProfile {
  return {
    profileId: 'default-profile',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    preferredAesthetics: ['cinematic_travel', 'casual_photo_dump', 'editorial'],
    photosPerPost: 6,
    soloPercentage: 30,
    groupPercentage: 25,
    sceneryPercentage: 45,
    preferredCoverStyle: 'auto',
    editingIntensity: 'balanced',
    preferredColorPalette: 'warm',
    preferredCaptionTone: 'storytelling',
    includeMusicSuggestions: true,
    includeHashtags: false,
    postingFrequency: 'trips_only',
    dontRepeatLastPost: true,
    personalizationEnabled: true,
    updatedAt: Date.now(),
  };
}

export function createDefaultUserPreference(): UserPreference {
  const categoryAffinities = Object.fromEntries(
    ALL_PHOTO_CATEGORIES.map((c) => [c, 0])
  ) as Record<PhotoCategory, number>;
  const aestheticAffinities = Object.fromEntries(
    ALL_AESTHETICS.map((a) => [a, 0])
  ) as Record<AestheticType, number>;
  const captionToneAffinities = Object.fromEntries(
    ALL_CAPTION_TONES.map((t) => [t, 0])
  ) as Record<CaptionTone, number>;

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    categoryAffinities,
    aestheticAffinities,
    captionToneAffinities,
    warmthPreferenceBias: 0,
    contrastPreferenceBias: 0,
    closeupVsFullbodyBias: 0,
    totalFeedbackCount: 0,
    updatedAt: Date.now(),
  };
}

export function migrateVersionedRecord<T extends { schemaVersion?: number }>(
  record: T,
  defaults: Partial<T>
): T & { schemaVersion: number } {
  const version = record.schemaVersion ?? 0;
  if (version >= CURRENT_SCHEMA_VERSION) {
    return { ...record, schemaVersion: CURRENT_SCHEMA_VERSION };
  }
  return {
    ...defaults,
    ...record,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

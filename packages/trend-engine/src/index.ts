import type { AestheticType, MusicSuggestion, TrendRecord } from '@instacurate/shared-schemas';

export interface TrendCatalogPayload {
  schemaVersion: number;
  catalogUpdatedAt: string;
  sourceNote: string;
  trends: TrendRecord[];
  musicCatalog: MusicSuggestion[];
}

/**
 * Built-in evergreen fallback catalog so offline usage and cold starts never fail
 * even when network requests are disabled or unavailable.
 */
export const EVERGREEN_FALLBACK_CATALOG: TrendCatalogPayload = {
  schemaVersion: 1,
  catalogUpdatedAt: '2026-12-01',
  sourceNote: 'Evergreen curated aesthetic templates bundled offline (no engagement metrics fabricated).',
  trends: [
    {
      trendId: 'evg-cinematic-story-arc',
      name: 'Six-Frame Travel Story Arc',
      category: 'storytelling',
      description: 'Open with a strong vertical 4:5 cover, establish the setting, weave a portrait and candid moment, and close on a quiet detail.',
      sourceUrl: 'https://creators.instagram.com/',
      isVerifiedRecent: false,
      observationDate: '2026-01-15',
      lastVerificationDate: '2026-12-01',
      confidence: 0.9,
      freshnessScore: 0.88,
      compatibleAesthetics: ['cinematic_travel', 'travel_lifestyle', 'trend_inspired'],
      suggestedCarouselStructure: ['cover', 'establishing', 'solo_highlight', 'social_moment', 'detail', 'closing'],
      editingCharacteristics: 'Warm highlights, mild shadow lift, subtle 12% film grain, 4:5 portrait framing.',
      captionCharacteristics: 'One grounded sentence with lowercase or restrained punctuation.',
      musicReferences: [
        { title: 'Sunset Lover', artist: 'Petit Biscuit', mood: 'Warm instrumental travel' },
        { title: 'Experience', artist: 'Ludovico Einaudi', mood: 'Cinematic strings build' },
      ],
    },
    {
      trendId: 'evg-unpolished-photo-dump',
      name: 'Unpolished Weekend Photo Dump',
      category: 'aesthetic',
      description: 'Mix table snapshots, candid laughter, street details, and slightly imperfect motion for an authentic lived-in pace.',
      sourceUrl: 'https://about.instagram.com/blog',
      isVerifiedRecent: false,
      observationDate: '2026-02-10',
      lastVerificationDate: '2026-12-01',
      confidence: 0.92,
      freshnessScore: 0.91,
      compatibleAesthetics: ['casual_photo_dump', 'candid_social', 'vintage_film'],
      suggestedCarouselStructure: ['cover', 'social_moment', 'detail', 'wildcard', 'closing'],
      editingCharacteristics: 'Natural color balance or mild vintage grain without heavy contrast.',
      captionCharacteristics: 'Dry humor, short lowercase phrase, or date stamp.',
      musicReferences: [
        { title: 'Electric Feel', artist: 'MGMT', mood: 'Upbeat nostalgic indie' },
        { title: 'Sunday Best', artist: 'Surfaces', mood: 'Sunny casual groove' },
      ],
    },
    {
      trendId: 'evg-editorial-gallery-grid',
      name: 'Editorial Negative-Space Sequence',
      category: 'editing',
      description: 'Alternate wide architectural compositions with tight detail crops while keeping color temperature consistent.',
      sourceUrl: 'https://creators.instagram.com/',
      isVerifiedRecent: false,
      observationDate: '2026-03-01',
      lastVerificationDate: '2026-12-01',
      confidence: 0.87,
      freshnessScore: 0.86,
      compatibleAesthetics: ['editorial', 'minimal', 'street_photography', 'moody'],
      suggestedCarouselStructure: ['cover', 'establishing', 'detail', 'solo_highlight', 'closing'],
      editingCharacteristics: 'Crisp micro-contrast, slightly desaturated greens/yellows, clean 4:5 or 1:1 crop.',
      captionCharacteristics: 'Two to four words, minimal or no hashtags.',
      musicReferences: [
        { title: 'Midnight City (Instrumental)', artist: 'M83', mood: 'Crisp nocturnal synth' },
        { title: 'Nuvole Bianche', artist: 'Ludovico Einaudi', mood: 'Minimal piano' },
      ],
    },
  ],
  musicCatalog: [
    {
      id: 'mus_petit_sunset',
      title: 'Sunset Lover',
      artist: 'Petit Biscuit',
      mood: 'Warm downtempo',
      bpmRange: '90-100 BPM',
      compatibleAesthetics: ['cinematic_travel', 'travel_lifestyle', 'bright_colorful'],
      sourceNote: 'Metadata suggestion only — verify availability inside Instagram Audio.',
    },
    {
      id: 'mus_surfaces_sunday',
      title: 'Sunday Best',
      artist: 'Surfaces',
      mood: 'Sunny casual',
      bpmRange: '110-120 BPM',
      compatibleAesthetics: ['casual_photo_dump', 'candid_social', 'bright_colorful'],
      sourceNote: 'Metadata suggestion only — verify availability inside Instagram Audio.',
    },
    {
      id: 'mus_khruangbin_time',
      title: 'Time (You and I)',
      artist: 'Khruangbin',
      mood: 'Warm groove',
      bpmRange: '105-115 BPM',
      compatibleAesthetics: ['vintage_film', 'casual_photo_dump', 'travel_lifestyle'],
      sourceNote: 'Metadata suggestion only — verify availability inside Instagram Audio.',
    },
    {
      id: 'mus_ryuichi_merry',
      title: 'Merry Christmas Mr. Lawrence',
      artist: 'Ryuichi Sakamoto',
      mood: 'Reflective editorial',
      bpmRange: '70-85 BPM',
      compatibleAesthetics: ['editorial', 'minimal', 'moody'],
      sourceNote: 'Metadata suggestion only — verify availability inside Instagram Audio.',
    },
    {
      id: 'mus_kaytranada_10',
      title: '10%',
      artist: 'KAYTRANADA ft. Kali Uchis',
      mood: 'Crisp street bounce',
      bpmRange: '105-115 BPM',
      compatibleAesthetics: ['street_photography', 'candid_social', 'trend_inspired'],
      sourceNote: 'Metadata suggestion only — verify availability inside Instagram Audio.',
    },
  ],
};

export function computeEffectiveFreshness(record: TrendRecord, referenceDateMs = Date.now()): number {
  const verifiedMs = Date.parse(record.lastVerificationDate);
  if (Number.isNaN(verifiedMs)) return record.freshnessScore;
  const ageDays = Math.max(0, (referenceDateMs - verifiedMs) / (1000 * 60 * 60 * 24));
  // Evergreen templates decay very slowly; recent trends decay over ~90 days
  const halfLifeDays = record.isVerifiedRecent ? 60 : 365;
  const decay = Math.pow(0.5, ageDays / halfLifeDays);
  return Math.max(0.2, Math.min(1, record.freshnessScore * decay));
}

export function matchTrendsForAesthetic(
  catalog: TrendCatalogPayload,
  aesthetic: AestheticType,
  referenceDateMs = Date.now()
): TrendRecord[] {
  return catalog.trends
    .filter((t) => t.compatibleAesthetics.includes(aesthetic) || aesthetic === 'trend_inspired')
    .map((t) => ({
      ...t,
      freshnessScore: computeEffectiveFreshness(t, referenceDateMs),
    }))
    .sort((a, b) => {
      if (a.isVerifiedRecent !== b.isVerifiedRecent) return a.isVerifiedRecent ? -1 : 1;
      return b.freshnessScore * b.confidence - a.freshnessScore * a.confidence;
    });
}

export function recommendMusicForAesthetic(
  catalog: TrendCatalogPayload,
  aesthetic: AestheticType,
  limit = 3
): MusicSuggestion[] {
  const matched = catalog.musicCatalog.filter(
    (m) => m.compatibleAesthetics.includes(aesthetic) || aesthetic === 'ai_selected'
  );
  const seen = new Set(matched.map((m) => m.id));
  const combined = [...matched, ...catalog.musicCatalog.filter((m) => !seen.has(m.id))];
  return combined.slice(0, limit);
}

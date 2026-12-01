import type { AestheticType, EditingPresetId } from '@instacurate/shared-schemas';

export const COLOR_TOKENS = {
  light: {
    background: '#FAF8F5',
    surface: '#FFFFFF',
    surfaceElevated: '#F3EFEA',
    ink: '#171513',
    inkSecondary: '#5F5952',
    inkMuted: '#8B837B',
    border: '#E6DFD6',
    accent: '#C45A32',
    accentInk: '#FFFFFF',
    accentSoft: '#F9EAE3',
    success: '#2C7A51',
    warning: '#B8741E',
    danger: '#B83838',
  },
  dark: {
    background: '#11100F',
    surface: '#1B1917',
    surfaceElevated: '#25221F',
    ink: '#F5F2ED',
    inkSecondary: '#B9B1A8',
    inkMuted: '#7E766E',
    border: '#2E2A26',
    accent: '#E0744B',
    accentInk: '#11100F',
    accentSoft: '#342119',
    success: '#48A873',
    warning: '#DFA048',
    danger: '#DF5A5A',
  },
} as const;

export const AESTHETIC_METADATA: Record<
  AestheticType,
  { label: string; tagline: string; swatch: string; defaultPreset: EditingPresetId }
> = {
  cinematic_travel: {
    label: 'Cinematic Travel',
    tagline: 'Warm highlights, story pacing, strong hero cover',
    swatch: '#9B5D3B',
    defaultPreset: 'cinematic',
  },
  casual_photo_dump: {
    label: 'Casual Photo Dump',
    tagline: 'Unfiltered moments, food, candid energy, relaxed flow',
    swatch: '#5F8467',
    defaultPreset: 'natural',
  },
  editorial: {
    label: 'Editorial',
    tagline: 'Clean lines, crisp contrast, gallery sequencing',
    swatch: '#3D3B38',
    defaultPreset: 'editorial',
  },
  minimal: {
    label: 'Minimal',
    tagline: 'Muted tones, breathing room, restrained palette',
    swatch: '#8A8882',
    defaultPreset: 'minimal',
  },
  vintage_film: {
    label: 'Vintage Film',
    tagline: 'Subtle grain, lifted shadows, nostalgic warmth',
    swatch: '#B6884E',
    defaultPreset: 'vintage_film',
  },
  moody: {
    label: 'Moody',
    tagline: 'Deep shadows, atmospheric contrast, quiet drama',
    swatch: '#3B4856',
    defaultPreset: 'moody',
  },
  bright_colorful: {
    label: 'Bright & Colorful',
    tagline: 'Sunlit clarity, rich chroma, upbeat energy',
    swatch: '#D47B34',
    defaultPreset: 'warm',
  },
  travel_lifestyle: {
    label: 'Travel Lifestyle',
    tagline: 'Portraits blended with destination context',
    swatch: '#4C7A89',
    defaultPreset: 'warm',
  },
  candid_social: {
    label: 'Candid Social',
    tagline: 'Laughter, table scenes, friends in motion',
    swatch: '#A85751',
    defaultPreset: 'natural',
  },
  street_photography: {
    label: 'Street Photography',
    tagline: 'Urban geometry, shadows, decisive moments',
    swatch: '#4F5459',
    defaultPreset: 'editorial',
  },
  trend_inspired: {
    label: 'Trend-Inspired',
    tagline: 'Guided by verified static aesthetic templates',
    swatch: '#7B5E8B',
    defaultPreset: 'cinematic',
  },
  ai_selected: {
    label: 'AI-Selected',
    tagline: 'Automatically matches the dominant mood of your photos',
    swatch: '#C45A32',
    defaultPreset: 'natural',
  },
};

export const TYPOGRAPHY_SCALE = {
  display: 'clamp(1.75rem, 4vw, 2.5rem)',
  title: '1.25rem',
  subtitle: '1rem',
  body: '0.9375rem',
  caption: '0.8125rem',
  micro: '0.75rem',
} as const;

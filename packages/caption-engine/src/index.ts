import type {
  AestheticType,
  CaptionSuggestion,
  CaptionTone,
  PhotoAnalysisResult,
  PhotoCategory,
  PhotoEvent,
} from '@instacurate/shared-schemas';

export interface CaptionGenerationInput {
  aesthetic: AestheticType;
  preferredTone: CaptionTone;
  analyses: readonly PhotoAnalysisResult[];
  event?: PhotoEvent;
  includeHashtags: boolean;
  maxHashtags?: number;
  recentlyUsedCaptions?: ReadonlySet<string>;
}

const PHRASE_BANK: Record<CaptionTone, string[]> = {
  short_minimal: [
    'Lately.',
    'Light and quiet.',
    'Still frames.',
    'Kept the best ones.',
    'A few from the roll.',
    'Slow afternoon.',
  ],
  funny: [
    'Took 200 photos so you only have to look at six.',
    'My camera roll needed an editor.',
    'Proof we left the house.',
    'Everything went mostly according to plan.',
    'Hydrated, mildly lost, well documented.',
  ],
  casual: [
    'A few favorites from the weekend.',
    'Good company and decent light.',
    'Catching up on the camera roll.',
    'Hours well spent.',
    'Nothing fancy, just glad we got out.',
  ],
  poetic: [
    'Sunlight held a little longer on the way back.',
    'Small details that stay after the noise settles.',
    'Salt air, long shadows, unhurried miles.',
    'Where the afternoon slowed down to match the light.',
    'Quiet corners and warm glass.',
  ],
  witty: [
    'Edited down to the ones where nobody blinked.',
    'Strong case for always carrying a spare battery.',
    'Out of office, into good light.',
    'Curated by math, approved by me.',
    'Low-key logistics, high-yield scenery.',
  ],
  storytelling: [
    'Started early, stayed for the late light, and kept the frames in between.',
    'The kind of day that starts with coffee and ends with tired feet and full pockets.',
    'Walked further than planned, ate better than expected, kept these for later.',
    'Between the long walks and the quiet pauses, this set sums it up.',
  ],
  travel: [
    'Miles on foot, golden hour on repeat.',
    'Postcards from the past few days.',
    'New streets, familiar rhythm.',
    'Notes from the road, in order.',
    'Left early enough to beat the crowd.',
  ],
  lowercase_aesthetic: [
    'good light & quiet streets',
    'a small collection from lately',
    'film tones and late afternoon',
    'kept these from the weekend',
    'slow pace, warm frame',
  ],
  no_caption: [''],
};

const CATEGORY_TAGS: Partial<Record<PhotoCategory, string[]>> = {
  landscape: ['#landscapephotography', '#goldenhour'],
  architecture: ['#architecture', '#streetlines'],
  food: ['#tableview', '#goodfood'],
  street: ['#streetphotography', '#citywalk'],
  solo_portrait: ['#portraitframe', '#naturallight'],
  group_photo: ['#goodcompany', '#weekendframes'],
  nature: ['#outdoors', '#quietplaces'],
  night: ['#nightframes', '#afterhours'],
};

const AESTHETIC_TAGS: Record<AestheticType, string[]> = {
  cinematic_travel: ['#cinematicframes', '#traveldiary'],
  casual_photo_dump: ['#photodump', '#cameraRoll'],
  editorial: ['#editorialmood', '#visualdiary'],
  minimal: ['#minimalframes', '#cleanlines'],
  vintage_film: ['#filmlook', '#grainandlight'],
  moody: ['#moodytones', '#shadowplay'],
  bright_colorful: ['#sunlit', '#colorstudy'],
  travel_lifestyle: ['#onthemove', '#weekendaway'],
  candid_social: ['#candidmoments', '#together'],
  street_photography: ['#streetframes', '#urbanlight'],
  trend_inspired: ['#curatedframes', '#instadraft'],
  ai_selected: ['#curatedstory', '#frames'],
};

function buildContextPhrase(event: PhotoEvent | undefined, analyses: readonly PhotoAnalysisResult[]): string | null {
  if (event?.locationLabel) {
    return `${event.locationLabel} —`;
  }
  const hasFood = analyses.some((a) => a.category === 'food');
  const hasLandscape = analyses.some((a) => a.category === 'landscape' || a.category === 'nature');
  const hasGroup = analyses.some((a) => a.category === 'group_photo');
  if (hasLandscape && hasFood) return 'Views and good tables.';
  if (hasGroup && hasFood) return 'Good friends, full table.';
  if (hasLandscape) return 'Open air and clear light.';
  return null;
}

function selectHashtags(
  aesthetic: AestheticType,
  analyses: readonly PhotoAnalysisResult[],
  maxTags: number
): string[] {
  const pool = new Set<string>(AESTHETIC_TAGS[aesthetic] ?? []);
  for (const a of analyses) {
    const tags = CATEGORY_TAGS[a.category];
    if (tags) {
      for (const t of tags) pool.add(t);
    }
  }
  return Array.from(pool).slice(0, maxTags);
}

export function generateCaptionSuggestions(input: CaptionGenerationInput): CaptionSuggestion[] {
  if (input.preferredTone === 'no_caption') {
    return [
      { id: 'cap_none', tone: 'no_caption', text: '', hashtags: [], confidence: 0.95 },
      {
        id: 'cap_minimal_alt',
        tone: 'short_minimal',
        text: PHRASE_BANK.short_minimal[0] ?? 'Lately.',
        hashtags: [],
        confidence: 0.72,
      },
      {
        id: 'cap_lowercase_alt',
        tone: 'lowercase_aesthetic',
        text: PHRASE_BANK.lowercase_aesthetic[0] ?? 'lately',
        hashtags: [],
        confidence: 0.7,
      },
    ];
  }

  const secondaryTonesByAesthetic: Record<AestheticType, [CaptionTone, CaptionTone]> = {
    cinematic_travel: ['poetic', 'travel'],
    casual_photo_dump: ['casual', 'funny'],
    editorial: ['short_minimal', 'lowercase_aesthetic'],
    minimal: ['short_minimal', 'lowercase_aesthetic'],
    vintage_film: ['poetic', 'lowercase_aesthetic'],
    moody: ['poetic', 'short_minimal'],
    bright_colorful: ['casual', 'travel'],
    travel_lifestyle: ['travel', 'storytelling'],
    candid_social: ['casual', 'witty'],
    street_photography: ['short_minimal', 'witty'],
    trend_inspired: ['lowercase_aesthetic', 'casual'],
    ai_selected: ['storytelling', 'short_minimal'],
  };

  const [alt1, alt2] = secondaryTonesByAesthetic[input.aesthetic] ?? ['casual', 'short_minimal'];
  const fallbackPool: CaptionTone[] = ['casual', 'storytelling', 'poetic', 'witty', 'short_minimal'];
  const toneSet = new Set<CaptionTone>([input.preferredTone, alt1, alt2]);
  for (const fb of fallbackPool) {
    if (toneSet.size >= 3) break;
    toneSet.add(fb);
  }
  const tones: CaptionTone[] = Array.from(toneSet).slice(0, 3);
  const contextAdd = buildContextPhrase(input.event, input.analyses);
  const hashtags = input.includeHashtags
    ? selectHashtags(input.aesthetic, input.analyses, input.maxHashtags ?? 5)
    : [];

  return tones.map((tone, idx) => {
    const bank = PHRASE_BANK[tone];
    const fresh = bank.filter((line) => !input.recentlyUsedCaptions?.has(line));
    const candidates = fresh.length > 0 ? fresh : bank;
    let text = candidates[idx % candidates.length] ?? 'A few from the roll.';

    if (tone === 'storytelling' && contextAdd && !text.includes(contextAdd)) {
      text = eventPrefix(input.event) ? `${eventPrefix(input.event)} ${text}` : `${text}`;
    } else if (tone === 'travel' && input.event?.locationLabel) {
      text = `${input.event.locationLabel}. ${text}`;
    }

    if (tone === 'lowercase_aesthetic') {
      text = text.toLowerCase();
    }

    return {
      id: `cap_${tone}_${idx}`,
      tone,
      text,
      hashtags: idx === 0 ? hashtags : hashtags.slice(0, 3),
      confidence: idx === 0 ? 0.88 : 0.78,
    };
  });
}

function eventPrefix(event?: PhotoEvent): string | null {
  if (!event?.locationLabel) return null;
  return `${event.locationLabel} —`;
}

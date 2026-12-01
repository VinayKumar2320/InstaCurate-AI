import React, { useState } from 'react';
import {
  ALL_AESTHETICS,
  ALL_CAPTION_TONES,
  type AestheticType,
  type CaptionTone,
  type UserStyleProfile,
} from '@instacurate/shared-schemas';
import { AESTHETIC_METADATA } from '@instacurate/design-tokens';

interface OnboardingWizardProps {
  profile: UserStyleProfile;
  onSave: (updated: UserStyleProfile) => void;
  onCancel?: () => void;
}

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  profile,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState<UserStyleProfile>({ ...profile });

  const toggleAesthetic = (a: AestheticType) => {
    setDraft((prev) => {
      const exists = prev.preferredAesthetics.includes(a);
      const next = exists
        ? prev.preferredAesthetics.filter((x) => x !== a)
        : [...prev.preferredAesthetics, a];
      return {
        ...prev,
        preferredAesthetics: next.length > 0 ? next : [a],
      };
    });
  };

  const updateSplit = (key: 'soloPercentage' | 'groupPercentage' | 'sceneryPercentage', value: number) => {
    setDraft((prev) => {
      const clamped = Math.max(0, Math.min(100, value));
      const others = (['soloPercentage', 'groupPercentage', 'sceneryPercentage'] as const).filter(
        (k) => k !== key
      );
      const rem = 100 - clamped;
      const prevOtherSum = prev[others[0]!] + prev[others[1]!];
      const o0 = prevOtherSum > 0 ? Math.round((prev[others[0]!] / prevOtherSum) * rem) : Math.round(rem / 2);
      const o1 = rem - o0;
      return {
        ...prev,
        [key]: clamped,
        [others[0]!]: o0,
        [others[1]!]: o1,
      };
    });
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="row-between">
        <div>
          <h2>Your Instagram Aesthetic</h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Pick the looks you gravitate toward. InstaCurate adapts automatically from your edits later.
          </p>
        </div>
        {onCancel && (
          <button className="btn btn-sm" onClick={onCancel}>
            Close
          </button>
        )}
      </div>

      <div>
        <div className="micro" style={{ marginBottom: 8 }}>SELECT ONE OR MORE AESTHETICS</div>
        <div className="grid-3">
          {ALL_AESTHETICS.map((a) => {
            const meta = AESTHETIC_METADATA[a];
            const active = draft.preferredAesthetics.includes(a);
            return (
              <button
                key={a}
                type="button"
                onClick={() => toggleAesthetic(a)}
                className="card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  background: active ? 'var(--accent-soft)' : 'var(--surface)',
                  padding: 12,
                }}
              >
                <div className="row" style={{ marginBottom: 4 }}>
                  <span
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 99,
                      background: meta.swatch,
                      display: 'inline-block',
                    }}
                  />
                  <strong style={{ fontSize: '0.9rem' }}>{meta.label}</strong>
                </div>
                <div className="micro">{meta.tagline}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid-2">
        <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong>Carousel Mix & Length</strong>
          <div className="slider-row">
            <span>Photos / post</span>
            <input
              type="range"
              min={2}
              max={15}
              value={draft.photosPerPost}
              onChange={(e) => setDraft({ ...draft, photosPerPost: Number(e.target.value) })}
            />
            <span>{draft.photosPerPost}</span>
          </div>
          <div className="slider-row">
            <span>Solo %</span>
            <input
              type="range"
              min={0}
              max={100}
              value={draft.soloPercentage}
              onChange={(e) => updateSplit('soloPercentage', Number(e.target.value))}
            />
            <span>{draft.soloPercentage}%</span>
          </div>
          <div className="slider-row">
            <span>Group %</span>
            <input
              type="range"
              min={0}
              max={100}
              value={draft.groupPercentage}
              onChange={(e) => updateSplit('groupPercentage', Number(e.target.value))}
            />
            <span>{draft.groupPercentage}%</span>
          </div>
          <div className="slider-row">
            <span>Scenery %</span>
            <input
              type="range"
              min={0}
              max={100}
              value={draft.sceneryPercentage}
              onChange={(e) => updateSplit('sceneryPercentage', Number(e.target.value))}
            />
            <span>{draft.sceneryPercentage}%</span>
          </div>
        </div>

        <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong>Style Details</strong>
          <label>
            <span className="micro">Preferred Cover</span>
            <select
              className="input"
              value={draft.preferredCoverStyle}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  preferredCoverStyle: e.target.value as UserStyleProfile['preferredCoverStyle'],
                })
              }
            >
              <option value="auto">AI Best Cover</option>
              <option value="solo_portrait">Solo Portrait</option>
              <option value="scenic">Scenic Establishing</option>
              <option value="candid">Candid Moment</option>
            </select>
          </label>
          <label>
            <span className="micro">Editing Intensity & Palette</span>
            <div className="row">
              <select
                className="input"
                value={draft.editingIntensity}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    editingIntensity: e.target.value as UserStyleProfile['editingIntensity'],
                  })
                }
              >
                <option value="none">No edits</option>
                <option value="subtle">Subtle</option>
                <option value="balanced">Balanced</option>
                <option value="bold">Bold</option>
              </select>
              <select
                className="input"
                value={draft.preferredColorPalette}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    preferredColorPalette: e.target.value as UserStyleProfile['preferredColorPalette'],
                  })
                }
              >
                <option value="warm">Warm</option>
                <option value="cool">Cool</option>
                <option value="neutral">Neutral</option>
                <option value="vibrant">Vibrant</option>
                <option value="film">Film</option>
              </select>
            </div>
          </label>
          <label>
            <span className="micro">Caption Tone & Posting Cadence</span>
            <div className="row">
              <select
                className="input"
                value={draft.preferredCaptionTone}
                onChange={(e) =>
                  setDraft({ ...draft, preferredCaptionTone: e.target.value as CaptionTone })
                }
              >
                {ALL_CAPTION_TONES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <select
                className="input"
                value={draft.postingFrequency}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    postingFrequency: e.target.value as UserStyleProfile['postingFrequency'],
                  })
                }
              >
                <option value="trips_only">Trips & Events</option>
                <option value="weekly">Weekly</option>
                <option value="few_per_week">Few times/week</option>
                <option value="daily">Daily</option>
              </select>
            </div>
          </label>
          <div className="row">
            <label className="row" style={{ gap: 6 }}>
              <input
                type="checkbox"
                checked={draft.includeMusicSuggestions}
                onChange={(e) => setDraft({ ...draft, includeMusicSuggestions: e.target.checked })}
              />
              <span style={{ fontSize: '0.86rem' }}>Music suggestions</span>
            </label>
            <label className="row" style={{ gap: 6 }}>
              <input
                type="checkbox"
                checked={draft.includeHashtags}
                onChange={(e) => setDraft({ ...draft, includeHashtags: e.target.checked })}
              />
              <span style={{ fontSize: '0.86rem' }}>Optional hashtags</span>
            </label>
          </div>
        </div>
      </div>

      <div className="row-between">
        <span className="micro">Saved locally on your device. Never synced or sold.</span>
        <button
          className="btn btn-primary"
          onClick={() => onSave({ ...draft, updatedAt: Date.now() })}
        >
          Save Aesthetic Profile
        </button>
      </div>
    </div>
  );
};

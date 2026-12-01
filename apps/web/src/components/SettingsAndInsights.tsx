import React from 'react';
import type {
  ExportRecord,
  ProcessingMode,
  UserPreference,
  UserStyleProfile,
} from '@instacurate/shared-schemas';
import type { TrendCatalogPayload } from '@instacurate/trend-engine';
import type { AppSettings } from '../lib/db.js';

interface SettingsAndInsightsProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  styleProfile: UserStyleProfile;
  onUpdateStyleProfile: (next: UserStyleProfile) => void;
  learnedPreference: UserPreference;
  onResetPersonalization: () => void;
  storageStats: {
    thumbnailCount: number;
    thumbnailBytes: number;
    analysisBytes: number;
    draftBytes: number;
    exportMetaBytes: number;
    totalTrackedBytes: number;
  };
  onClearThumbnails: () => void;
  onWipeAllData: () => void;
  trendCatalog: TrendCatalogPayload;
  onRefreshTrends: () => void;
  exportHistory: ExportRecord[];
  onEditAestheticProfile: () => void;
}

export const SettingsAndInsights: React.FC<SettingsAndInsightsProps> = ({
  settings,
  onUpdateSettings,
  styleProfile,
  onUpdateStyleProfile,
  learnedPreference,
  onResetPersonalization,
  storageStats,
  onClearThumbnails,
  onWipeAllData,
  trendCatalog,
  onRefreshTrends,
  exportHistory,
  onEditAestheticProfile,
}) => {
  const fmtKb = (b: number) => (b > 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(2)} MB` : `${Math.round(b / 1024)} KB`);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Profile & Personalization */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row-between">
          <div>
            <h3>Personal Style & Learning</h3>
            <div className="micro">
              {learnedPreference.totalFeedbackCount} local feedback signals recorded · Preferred aesthetics:{' '}
              {styleProfile.preferredAesthetics.map((a) => a.replace(/_/g, ' ')).join(', ')}
            </div>
          </div>
          <button className="btn btn-sm btn-soft" onClick={onEditAestheticProfile}>
            Edit Style Quiz
          </button>
        </div>

        <div className="row">
          <label className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={styleProfile.personalizationEnabled}
              onChange={(e) =>
                onUpdateStyleProfile({ ...styleProfile, personalizationEnabled: e.target.checked })
              }
            />
            <span>Adaptive preference learning</span>
          </label>
          <label className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={styleProfile.dontRepeatLastPost}
              onChange={(e) =>
                onUpdateStyleProfile({ ...styleProfile, dontRepeatLastPost: e.target.checked })
              }
            />
            <span>Don&apos;t repeat my last post</span>
          </label>
          <button className="btn btn-sm" onClick={onResetPersonalization}>
            Reset Learned Weights
          </button>
        </div>
      </div>

      {/* Trend Explorer */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row-between">
          <div>
            <h3>Trend Explorer</h3>
            <div className="micro">
              Last updated: {trendCatalog.catalogUpdatedAt} · {trendCatalog.sourceNote}
            </div>
          </div>
          <button
            className="btn btn-sm"
            disabled={!settings.allowOptionalNetwork}
            onClick={onRefreshTrends}
          >
            Refresh Static Catalog
          </button>
        </div>
        <div className="grid-2">
          {trendCatalog.trends.map((t) => (
            <div key={t.trendId} className="card-elevated">
              <div className="row-between" style={{ marginBottom: 4 }}>
                <strong style={{ fontSize: '0.92rem' }}>{t.name}</strong>
                <span className={`pill ${t.isVerifiedRecent ? 'pill-success' : ''}`}>
                  {t.isVerifiedRecent ? 'Recent Verified' : 'Evergreen'}
                </span>
              </div>
              <p className="muted" style={{ margin: '0 0 6px', fontSize: '0.84rem' }}>
                {t.description}
              </p>
              <div className="micro">
                Observed: {t.observationDate} · Verified: {t.lastVerificationDate}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Background Processing & Notifications */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3>Background Processing & Checkpoints</h3>
        <div className="row">
          {(
            [
              ['automatic', 'Automatic'],
              ['fast', 'Fast'],
              ['battery_saver', 'Battery Saver'],
              ['charging_only', 'Charging Only'],
              ['manual', 'Manual'],
            ] as Array<[ProcessingMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              className={`btn btn-sm ${settings.processingMode === mode ? 'btn-primary' : ''}`}
              onClick={() => onUpdateSettings({ ...settings, processingMode: mode })}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="row" style={{ gap: 8 }}>
          <input
            type="checkbox"
            checked={settings.notificationsEnabled}
            onChange={async (e) => {
              const want = e.target.checked;
              if (want && typeof Notification !== 'undefined' && Notification.permission === 'default') {
                await Notification.requestPermission();
              }
              onUpdateSettings({ ...settings, notificationsEnabled: want });
            }}
          />
          <span>Notify when drafts finish (while browser supports local notifications)</span>
        </label>
        <p className="micro" style={{ margin: 0 }}>
          Browser note: In the PWA, image analysis runs in a Web Worker while the app is open and saves checkpoints in IndexedDB. Native Android (WorkManager) and iOS (BGTaskScheduler) support OS-scheduled background execution.
        </p>
      </div>

      {/* Storage Management */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row-between">
          <h3>Storage Management</h3>
          <span className="micro">LRU Budget: {fmtKb(settings.cacheBudgetBytes)}</span>
        </div>
        <div className="grid-3">
          <div className="card-elevated">
            <div className="micro">Thumbnail Cache ({storageStats.thumbnailCount} items)</div>
            <strong>{fmtKb(storageStats.thumbnailBytes)}</strong>
          </div>
          <div className="card-elevated">
            <div className="micro">Analysis Database</div>
            <strong>{fmtKb(storageStats.analysisBytes)}</strong>
          </div>
          <div className="card-elevated">
            <div className="micro">Drafts & History</div>
            <strong>{fmtKb(storageStats.draftBytes + storageStats.exportMetaBytes)}</strong>
          </div>
        </div>
        <div className="row">
          <button className="btn btn-sm" onClick={onClearThumbnails}>
            Clear Thumbnail Cache
          </button>
          <button className="btn btn-sm" style={{ color: 'var(--danger)' }} onClick={onWipeAllData}>
            Delete All Analysis & Draft Data
          </button>
        </div>
      </div>

      {/* Privacy & Network Controls */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3>Privacy & Application Settings</h3>
        <label className="row" style={{ gap: 8 }}>
          <input
            type="checkbox"
            checked={settings.allowOptionalNetwork}
            onChange={(e) => onUpdateSettings({ ...settings, allowOptionalNetwork: e.target.checked })}
          />
          <span>Allow optional static trend catalog updates (Photos never leave device either way)</span>
        </label>
        <label className="row" style={{ gap: 8 }}>
          <input
            type="checkbox"
            checked={settings.neuralVisionEnabled}
            onChange={(e) => onUpdateSettings({ ...settings, neuralVisionEnabled: e.target.checked })}
          />
          <span>Enable optional MobileNetV3-Small ONNX neural classifier (5.36 MB, SHA-256 verified, cached locally)</span>
        </label>
        <div className="row">
          <span className="micro">Appearance:</span>
          {(['system', 'light', 'dark'] as const).map((t) => (
            <button
              key={t}
              className={`pill ${settings.theme === t ? 'pill-accent' : ''}`}
              style={{ cursor: 'pointer' }}
              onClick={() => onUpdateSettings({ ...settings, theme: t })}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Post History */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h3>Post & Export History ({exportHistory.length})</h3>
        {exportHistory.length === 0 ? (
          <p className="micro" style={{ margin: 0 }}>No exports recorded yet.</p>
        ) : (
          exportHistory.map((ex) => (
            <div key={ex.exportId} className="card-elevated row-between">
              <div>
                <strong>{ex.collectionName}</strong> · {ex.exportedAssetIds.length} slides
                <div className="micro">
                  {new Date(ex.exportedAt).toLocaleString()} · EXIF stripped: {ex.exifStripped ? 'Yes' : 'No'}
                </div>
              </div>
              <span className="pill">{ex.targetPlatform}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

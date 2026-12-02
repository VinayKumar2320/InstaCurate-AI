import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultStyleProfile,
  createDefaultUserPreference,
  type AnalysisJob,
  type CarouselDraft,
  type DuplicateCluster,
  type ExportRecord,
  type FeedbackEvent,
  type PhotoAnalysisResult,
  type PhotoAssetReference,
  type PhotoEvent,
  type PublishingLifecycleState,
  type UserPreference,
  type UserStyleProfile,
} from '@instacurate/shared-schemas';
import {
  createAnalysisJob,
  advanceJobCheckpoint,
  detectDuplicateClusters,
  discoverEvents,
  excludePhotoEvent,
  mergePhotoEvents,
  renamePhotoEvent,
  splitPhotoEvent,
} from '@instacurate/shared-core';
import { applyFeedbackToPreference, resetUserPreference } from '@instacurate/ranking-engine';
import { generateMultiDrafts } from '@instacurate/draft-generator';
import { EVERGREEN_FALLBACK_CATALOG, type TrendCatalogPayload } from '@instacurate/trend-engine';
import {
  DEFAULT_APP_SETTINGS,
  localDb,
  type AppSettings,
} from './lib/db.js';
import { parseJpegExif } from './lib/exif.js';
import { createLabeledDemoPack } from './lib/demoAssets.js';
import type { AnalyzeWorkerMessage } from './workers/analyzer.worker.js';
import { LandingPage } from './components/LandingPage.js';
import { OnboardingWizard } from './components/OnboardingWizard.js';
import { DraftWorkspace } from './components/DraftWorkspace.js';
import { SettingsAndInsights } from './components/SettingsAndInsights.js';
import { DraftsIcon, HomeIcon, MemoriesIcon, ProfileIcon, ShieldIcon, SparkIcon } from './components/Icons.js';

type TabId = 'home' | 'memories' | 'drafts' | 'profile';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const isStandalone = useMemo(
    () =>
      typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as { standalone?: boolean }).standalone === true ||
        new URLSearchParams(window.location.search).get('mode') === 'app'),
    []
  );

  const [viewMode, setViewMode] = useState<'landing' | 'app'>(isStandalone ? 'app' : 'landing');
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [styleProfile, setStyleProfile] = useState<UserStyleProfile>(createDefaultStyleProfile());
  const [learnedPref, setLearnedPref] = useState<UserPreference>(createDefaultUserPreference());
  const [assets, setAssets] = useState<PhotoAssetReference[]>([]);
  const [analyses, setAnalyses] = useState<Map<string, PhotoAnalysisResult>>(new Map());
  const [clusters, setClusters] = useState<DuplicateCluster[]>([]);
  const [events, setEvents] = useState<PhotoEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<CarouselDraft[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string>('');
  const [limitationNote, setLimitationNote] = useState<string | undefined>();
  const [exportHistory, setExportHistory] = useState<ExportRecord[]>([]);
  const [trendCatalog, setTrendCatalog] = useState<TrendCatalogPayload>(EVERGREEN_FALLBACK_CATALOG);
  const [activeJob, setActiveJob] = useState<AnalysisJob | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [thumbUrls, setThumbUrls] = useState<Map<string, string>>(new Map());
  const [storageStats, setStorageStats] = useState({
    thumbnailCount: 0,
    thumbnailBytes: 0,
    analysisBytes: 0,
    draftBytes: 0,
    exportMetaBytes: 0,
    totalTrackedBytes: 0,
  });
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // In-memory original Blob map for active session (never copies entire library permanently)
  const sessionBlobsRef = useRef<Map<string, Blob>>(new Map());
  const workerRef = useRef<Worker | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Theme application
  useEffect(() => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved = settings.theme === 'system' ? (prefersDark ? 'dark' : 'light') : settings.theme;
    document.documentElement.setAttribute('data-theme', resolved);
  }, [settings.theme]);

  // PWA install prompt listener
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const refreshStorageStats = useCallback(async () => {
    const stats = await localDb.getAllStorageStats();
    setStorageStats(stats);
  }, []);

  // Load persisted IndexedDB state on boot
  useEffect(() => {
    let mounted = true;
    async function hydrate() {
      const [
        savedSettings,
        savedProfile,
        savedPref,
        savedAssets,
        savedAnalyses,
        savedClusters,
        savedEvents,
        savedDrafts,
        savedExports,
        savedThumbs,
        savedJobs,
      ] = await Promise.all([
        localDb.getSettings(),
        localDb.getStyleProfile(),
        localDb.getUserPreference(),
        localDb.getAssets(),
        localDb.getAnalyses(),
        localDb.getClusters(),
        localDb.getEvents(),
        localDb.getDrafts(),
        localDb.getExports(),
        localDb.getThumbnails(),
        localDb.getJobs(),
      ]);

      if (!mounted) return;
      setSettings(savedSettings);
      setStyleProfile(savedProfile);
      setLearnedPref(savedPref);
      setAssets(savedAssets);
      setAnalyses(new Map(savedAnalyses.map((a) => [a.assetId, a])));
      setClusters(savedClusters);
      setEvents(savedEvents);
      setDrafts(savedDrafts);
      if (savedDrafts[0]) setSelectedDraftId(savedDrafts[0].draftId);
      setExportHistory(savedExports);

      const urlMap = new Map<string, string>();
      for (const t of savedThumbs) {
        urlMap.set(t.assetId, URL.createObjectURL(t.blob));
      }
      setThumbUrls(urlMap);

      const unfinished = savedJobs.find((j) => j.status === 'running' || j.status === 'paused');
      if (unfinished) {
        setStatusBanner(
          `Resumed saved checkpoint (${unfinished.processedItems}/${unfinished.totalItems} analyzed). Select files again if browser session cleared file handles.`
        );
      }

      await refreshStorageStats();

      if (savedSettings.allowOptionalNetwork && navigator.onLine) {
        try {
          const resp = await fetch('/data/trends.json');
          if (resp.ok) {
            const data = (await resp.json()) as TrendCatalogPayload;
            if (mounted) setTrendCatalog(data);
          }
        } catch {
          // Offline fallback already loaded
        }
      }
    }
    hydrate();
    return () => {
      mounted = false;
    };
  }, [refreshStorageStats]);

  const getThumbUrl = useCallback((assetId: string) => thumbUrls.get(assetId), [thumbUrls]);

  const getSourceBlob = useCallback(async (assetId: string): Promise<Blob | undefined> => {
    const inMem = sessionBlobsRef.current.get(assetId);
    if (inMem) return inMem;
    // Fallback to persisted thumbnail blob if original session handle expired
    const thumbs = await localDb.getThumbnails();
    return thumbs.find((t) => t.assetId === assetId)?.blob;
  }, []);

  const runDraftGeneration = useCallback(
    async (
      currAssets: PhotoAssetReference[],
      currAnalyses: Map<string, PhotoAnalysisResult>,
      currClusters: DuplicateCluster[],
      currEvent?: PhotoEvent,
      currProfile: UserStyleProfile = styleProfile,
      currPref: UserPreference = learnedPref
    ) => {
      const exportedIds = new Set<string>();
      for (const ex of exportHistory) {
        for (const id of ex.exportedAssetIds) exportedIds.add(id);
      }
      const out = generateMultiDrafts({
        assets: currAssets,
        analyses: currAnalyses,
        clusters: currClusters,
        event: currEvent,
        styleProfile: currProfile,
        learnedPreference: currPref,
        trendCatalog,
        previouslyExportedAssetIds: exportedIds,
      });
      setDrafts(out.drafts);
      setLimitationNote(out.limitationNote);
      if (out.drafts[0]) setSelectedDraftId(out.drafts[0].draftId);
      await localDb.replaceDrafts(out.drafts);
      await refreshStorageStats();
    },
    [styleProfile, learnedPref, exportHistory, trendCatalog, refreshStorageStats]
  );

  const processBlobsInWorker = useCallback(
    async (incoming: Array<{ asset: PhotoAssetReference; blob: Blob }>) => {
      if (incoming.length === 0) return;

      for (const item of incoming) {
        sessionBlobsRef.current.set(item.asset.id, item.blob);
      }

      const mergedAssetsMap = new Map(assets.map((a) => [a.id, a]));
      for (const item of incoming) mergedAssetsMap.set(item.asset.id, item.asset);
      const allAssets = Array.from(mergedAssetsMap.values());
      setAssets(allAssets);
      await localDb.saveAssets(allAssets);

      const job = createAnalysisJob('quality_assessment', incoming.length, `batch_${Date.now()}`);
      setActiveJob({ ...job, status: 'running' });

      const worker = new Worker(new URL('./workers/analyzer.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      const updatedAnalyses = new Map(analyses);
      const pinnedIds = new Set<string>(drafts.flatMap((d) => d.photos.map((p) => p.assetId)));
      let currJob = job;
      let succeededCount = 0;
      const failedItems: string[] = [];

      worker.onmessage = async (ev: MessageEvent<AnalyzeWorkerMessage>) => {
        const msg = ev.data;
        if (msg.type === 'item_done' && msg.result && msg.assetId) {
          succeededCount += 1;
          updatedAnalyses.set(msg.assetId, msg.result);
          setAnalyses(new Map(updatedAnalyses));
          await localDb.saveAnalyses([msg.result]);

          if (msg.updatedWidth && msg.updatedHeight) {
            const target = mergedAssetsMap.get(msg.assetId);
            if (target) {
              target.width = msg.updatedWidth;
              target.height = msg.updatedHeight;
              await localDb.saveAssets([target]);
            }
          }

          if (msg.thumbnailBlob) {
            const thumbObjUrl = URL.createObjectURL(msg.thumbnailBlob);
            setThumbUrls((prev) => {
              const oldUrl = prev.get(msg.assetId!);
              if (oldUrl) URL.revokeObjectURL(oldUrl);
              const next = new Map(prev);
              next.set(msg.assetId!, thumbObjUrl);
              return next;
            });
            await localDb.saveThumbnail(
              {
                assetId: msg.assetId,
                blob: msg.thumbnailBlob,
                sizeBytes: msg.thumbnailBlob.size,
                lastAccessedAt: Date.now(),
                createdAt: Date.now(),
              },
              pinnedIds,
              settings.cacheBudgetBytes
            );
          }

          currJob = advanceJobCheckpoint(currJob, msg.processed ?? 0, msg.assetId);
          setActiveJob(currJob);
          await localDb.saveJob(currJob);
        } else if (msg.type === 'progress') {
          currJob = advanceJobCheckpoint(currJob, msg.processed ?? 0);
          setActiveJob(currJob);
        } else if (msg.type === 'error') {
          const target = msg.assetId ? mergedAssetsMap.get(msg.assetId) : undefined;
          const label = target?.fileName ?? msg.assetId ?? 'file';
          failedItems.push(`${label} (${msg.message ?? 'unsupported format'})`);
          if (target) {
            mergedAssetsMap.delete(target.id);
          }
          currJob = advanceJobCheckpoint(currJob, msg.processed ?? 0, msg.assetId);
          setActiveJob(currJob);
          await localDb.saveJob(currJob);
        } else if (msg.type === 'batch_complete') {
          worker.terminate();
          workerRef.current = null;
          const finalAssets = Array.from(mergedAssetsMap.values());
          setAssets(finalAssets);
          await localDb.saveAssets(finalAssets);

          const detectedClusters = detectDuplicateClusters(finalAssets, updatedAnalyses);
          setClusters(detectedClusters);
          await localDb.saveClusters(detectedClusters);

          const discoveredEvents = discoverEvents(finalAssets, updatedAnalyses, events);
          setEvents(discoveredEvents);
          await localDb.saveEvents(discoveredEvents);

          if (finalAssets.length > 0 && updatedAnalyses.size > 0) {
            await runDraftGeneration(finalAssets, updatedAnalyses, detectedClusters);
          }
          setActiveJob(null);

          if (succeededCount === 0 && failedItems.length > 0) {
            setStatusBanner(
              `Could not process ${failedItems.length} file(s): ${failedItems.slice(0, 2).join(', ')}. Use JPEG, PNG, or WebP images.`
            );
            return;
          }

          const warnSuffix =
            failedItems.length > 0 ? ` (${failedItems.length} corrupted/unsupported file(s) skipped)` : '';
          setStatusBanner(`Analyzed ${succeededCount || incoming.length} photos locally. 3 drafts ready.${warnSuffix}`);

          if (
            settings.notificationsEnabled &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            new Notification('InstaCurate AI', {
              body: `Your ${succeededCount || incoming.length} photographs have 3 distinct Instagram drafts ready.`,
              icon: '/icons/icon-192.png',
            });
          }
          setActiveTab('drafts');
        }
      };

      worker.postMessage({
        type: 'analyze_batch',
        assets: incoming,
        alreadyAnalyzedIds: Array.from(analyses.keys()),
        enableNeuralModel: settings.neuralVisionEnabled,
        allowNetworkFetch: settings.allowOptionalNetwork,
        modelUrl: '/models/mobilenet_v3_small_int8.onnx',
        expectedSha256: 'ad4a68661dd5d68b923f47cc33529dd75237a5168575cf401dfec84db40b9e10',
      });
    },
    [assets, analyses, drafts, events, settings, runDraftGeneration]
  );

  const handleFilesSelected = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setStatusBanner(`Reading EXIF metadata for ${fileArr.length} photos locally...`);

    const batch: Array<{ asset: PhotoAssetReference; blob: Blob }> = [];
    for (const f of fileArr) {
      const lower = f.name.toLowerCase();
      const isRaw = /\.(dng|cr2|cr3|nef|arw|rw2|orf|raw)$/i.test(lower);
      const inferredMime =
        f.type ||
        (lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
            ? 'image/webp'
            : lower.endsWith('.heic') || lower.endsWith('.heif')
              ? 'image/heic'
              : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
                ? 'image/jpeg'
                : isRaw
                  ? 'image/x-raw'
                  : 'application/octet-stream');
      const isSupportedImage =
        !isRaw && (inferredMime.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(lower));
      const exif =
        inferredMime.includes('jpeg') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')
          ? await parseJpegExif(f)
          : { orientation: 1 };
      const id = `web_${f.name}_${f.size}_${f.lastModified}`;
      const ts = exif.createdAt ?? f.lastModified ?? Date.now();
      batch.push({
        asset: {
          id,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          platform: 'web',
          nativeUri: `picker://${f.name}`,
          fileName: f.name,
          mimeType: inferredMime,
          width: 0,
          height: 0,
          orientation: exif.orientation,
          fileSizeBytes: f.size,
          createdAt: ts,
          modifiedAt: f.lastModified || ts,
          location: exif.location,
          isFavorite: false,
          albumNames: ['Selected Photos'],
          mediaType: isSupportedImage ? 'image' : 'unsupported',
          accessible: true,
        },
        blob: f,
      });
    }

    await processBlobsInWorker(batch);
  };

  const handleLoadDemoPack = async () => {
    const demo = await createLabeledDemoPack();
    await processBlobsInWorker(demo);
  };

  const handleRecordFeedback = async (
    partial: Omit<FeedbackEvent, 'feedbackId' | 'schemaVersion' | 'timestamp'>
  ) => {
    const ev: FeedbackEvent = {
      ...partial,
      feedbackId: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      timestamp: Date.now(),
    };
    const nextPref = applyFeedbackToPreference(learnedPref, ev, styleProfile.personalizationEnabled);
    setLearnedPref(nextPref);
    await Promise.all([localDb.saveFeedback(ev), localDb.saveUserPreference(nextPref)]);
  };

  const handleRecoverExcluded = async (assetId: string) => {
    const existing = analyses.get(assetId);
    if (!existing) return;
    const updated: PhotoAnalysisResult = { ...existing, userRecovered: true };
    const next = new Map(analyses);
    next.set(assetId, updated);
    setAnalyses(next);
    await localDb.saveAnalyses([updated]);
    await runDraftGeneration(assets, next, clusters);
  };

  if (viewMode === 'landing') {
    return (
      <LandingPage
        onLaunchApp={() => setViewMode('app')}
        canInstallPwa={Boolean(installPrompt)}
        onInstallPwa={async () => {
          if (!installPrompt) return;
          await installPrompt.prompt();
          await installPrompt.userChoice;
          setInstallPrompt(null);
        }}
        isStandalone={isStandalone}
        theme={settings.theme}
        onToggleTheme={async () => {
          const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
          const next = { ...settings, theme: nextTheme as AppSettings['theme'] };
          setSettings(next);
          await localDb.saveSettings(next);
        }}
      />
    );
  }

  const excludedAnalyses = Array.from(analyses.values()).filter((a) => a.stage1Excluded && !a.userRecovered);
  const selectedEvent = events.find((e) => e.eventId === selectedEventId);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-mark">
          <img src="/icons/icon.svg" alt="" />
          <div>
            <div>InstaCurate AI</div>
            <div className="micro" style={{ fontWeight: 400 }}>On-device studio</div>
          </div>
        </div>
        <div className="row">
          <span className="pill">
            <ShieldIcon size={13} /> Local-only
          </span>
          <button className="btn btn-sm" onClick={() => setViewMode('landing')}>
            About / Install
          </button>
        </div>
      </header>

      <main className="page-content">
        {statusBanner && (
          <div className="card-elevated row-between">
            <span style={{ fontSize: '0.88rem' }}>{statusBanner}</span>
            <button className="btn btn-sm" onClick={() => setStatusBanner(null)}>
              Dismiss
            </button>
          </div>
        )}

        {activeJob && (
          <div className="card">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <strong>Analyzing photographs locally...</strong>
              <div className="row">
                <span className="micro">
                  {activeJob.processedItems} / {activeJob.totalItems}
                </span>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    workerRef.current?.terminate();
                    workerRef.current = null;
                    setActiveJob(null);
                    setStatusBanner('Analysis paused. Checkpoint saved in IndexedDB.');
                  }}
                >
                  Pause
                </button>
              </div>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.round(activeJob.progress * 100)}%` }} />
            </div>
          </div>
        )}

        {showOnboarding && (
          <OnboardingWizard
            profile={styleProfile}
            onSave={async (updated) => {
              setStyleProfile(updated);
              await localDb.saveStyleProfile(updated);
              const nextSettings = { ...settings, onboardingCompleted: true };
              setSettings(nextSettings);
              await localDb.saveSettings(nextSettings);
              setShowOnboarding(false);
              if (assets.length > 0) {
                await runDraftGeneration(assets, analyses, clusters, undefined, updated, learnedPref);
              }
            }}
            onCancel={() => setShowOnboarding(false)}
          />
        )}

        {activeTab === 'home' && !showOnboarding && (
          <>
            <section className="hero-card">
              <div className="row-between" style={{ marginBottom: 8 }}>
                <div className="row">
                  <span className="pill pill-accent">Zero-Effort Curation</span>
                  <button
                    className={`pill ${settings.neuralVisionEnabled ? 'pill-success' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={async () => {
                      const next = { ...settings, neuralVisionEnabled: !settings.neuralVisionEnabled };
                      setSettings(next);
                      await localDb.saveSettings(next);
                    }}
                  >
                    {settings.neuralVisionEnabled ? 'Neural Vision: ON (MobileNetV3 5.36 MB)' : 'CV Baseline (Enable MobileNetV3)'}
                  </button>
                </div>
                {!settings.onboardingCompleted && (
                  <button className="btn btn-sm btn-soft" onClick={() => setShowOnboarding(true)}>
                    Customize Aesthetic
                  </button>
                )}
              </div>
              <h2 className="serif-title" style={{ fontSize: '1.55rem', marginBottom: 8 }}>
                Select a trip or folder. Get 3 distinct Instagram drafts.
              </h2>
              <p className="muted" style={{ marginTop: 0, marginBottom: 16 }}>
                Photos stay inside your browser sandbox. Duplicate bursts, blurry frames, and screenshots are filtered without modifying or deleting any originals.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files) handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />

              <div className="row">
                <button
                  className="btn btn-primary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <SparkIcon size={16} /> Choose Photos
                </button>
                {'showOpenFilePicker' in window && (
                  <button
                    className="btn"
                    onClick={async () => {
                      try {
                        const handles = await (
                          window as unknown as {
                            showOpenFilePicker: (opts: unknown) => Promise<FileSystemFileHandle[]>;
                          }
                        ).showOpenFilePicker({
                          multiple: true,
                          types: [
                            {
                              description: 'Images',
                              accept: { 'image/*': ['.jpg', '.jpeg', '.png', '.webp', '.heic'] },
                            },
                          ],
                        });
                        const files = await Promise.all(handles.map((h) => h.getFile()));
                        await handleFilesSelected(files);
                      } catch {
                        // User cancelled picker
                      }
                    }}
                  >
                    Native File Picker
                  </button>
                )}
                <button className="btn btn-soft" onClick={handleLoadDemoPack}>
                  Try Labeled Demo Pack (10 photos)
                </button>
              </div>
            </section>

            <section className="grid-3">
              <div className="card">
                <div className="micro">ANALYZED PHOTOS</div>
                <strong style={{ fontSize: '1.5rem' }}>{assets.length}</strong>
                <div className="micro">{excludedAnalyses.length} filtered (screenshots/small)</div>
              </div>
              <div className="card">
                <div className="micro">DUPLICATE CLUSTERS</div>
                <strong style={{ fontSize: '1.5rem' }}>{clusters.length}</strong>
                <div className="micro">Best shot kept per burst</div>
              </div>
              <div className="card">
                <div className="micro">READY DRAFTS</div>
                <strong style={{ fontSize: '1.5rem' }}>{drafts.length}</strong>
                <div className="micro">{events.filter((e) => !e.parentEventId).length} discovered trips/events</div>
              </div>
            </section>

            {excludedAnalyses.length > 0 && (
              <section className="card">
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <strong>Stage 1 Excluded Candidates ({excludedAnalyses.length})</strong>
                  <span className="micro">Never deleted — tap Recover to include in ranking</span>
                </div>
                <div className="row">
                  {excludedAnalyses.map((ex) => {
                    const asset = assets.find((a) => a.id === ex.assetId);
                    return (
                      <div key={ex.assetId} className="card-elevated row" style={{ padding: 8 }}>
                        <span className="micro">
                          {asset?.fileName ?? ex.assetId} ({ex.exclusionReason})
                        </span>
                        <button className="btn btn-sm" onClick={() => handleRecoverExcluded(ex.assetId)}>
                          Recover
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}

        {activeTab === 'memories' && !showOnboarding && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="row-between">
              <h2>Trips & Memories</h2>
              <span className="micro">Auto-clustered by timestamps & EXIF GPS (never fabricated)</span>
            </div>

            {events.length === 0 ? (
              <div className="card">
                <p className="muted" style={{ margin: 0 }}>
                  Analyze a batch of photos on the Home tab to automatically discover trips, outings, and nested sub-events.
                </p>
              </div>
            ) : selectedEvent ? (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="row-between">
                  <div>
                    <button className="btn btn-sm" onClick={() => setSelectedEventId(null)}>
                      ← All Events
                    </button>
                    <h3 style={{ marginTop: 8 }}>{selectedEvent.title}</h3>
                    <div className="micro">
                      {selectedEvent.assetIds.length} photos · {selectedEvent.category.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      await runDraftGeneration(assets, analyses, clusters, selectedEvent);
                      setActiveTab('drafts');
                    }}
                  >
                    Generate 3 Drafts for Event
                  </button>
                </div>

                <div className="photo-grid">
                  {selectedEvent.assetIds.map((id) => {
                    const url = getThumbUrl(id);
                    const analysis = analyses.get(id);
                    return (
                      <div key={id} className="photo-tile">
                        {url && <img src={url} alt="" />}
                        <span className="photo-badge">
                          {analysis?.faces.matchedUserReference
                            ? 'You'
                            : analysis?.category.replace(/_/g, ' ') ?? 'photo'}
                        </span>
                        {analysis && analysis.faces.faceCount > 0 && (
                          <button
                            className="btn btn-sm"
                            style={{
                              position: 'absolute',
                              top: 5,
                              right: 5,
                              padding: '2px 7px',
                              fontSize: '0.68rem',
                            }}
                            onClick={async () => {
                              const nextVal = !analysis.faces.matchedUserReference;
                              const updated: PhotoAnalysisResult = {
                                ...analysis,
                                faces: { ...analysis.faces, matchedUserReference: nextVal },
                              };
                              const nextMap = new Map(analyses);
                              nextMap.set(id, updated);
                              setAnalyses(nextMap);
                              await localDb.saveAnalyses([updated]);
                            }}
                          >
                            {analysis.faces.matchedUserReference ? '✓ Me' : 'This is me'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid-2">
                {events
                  .filter((e) => !e.isExcluded)
                  .map((ev, idx, visible) => (
                    <div key={ev.eventId} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="row-between">
                        <strong>{ev.title}</strong>
                        <span className="pill">
                          {ev.parentEventId ? 'Sub-event' : ev.category.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="micro">
                        {ev.assetIds.length} photos · {new Date(ev.startTime).toLocaleDateString()}
                        {ev.centroidLocation
                          ? ` · GPS ${ev.centroidLocation.latitude.toFixed(2)}, ${ev.centroidLocation.longitude.toFixed(2)}`
                          : ' · No GPS metadata'}
                      </div>
                      <div className="row">
                        <button className="btn btn-sm btn-primary" onClick={() => setSelectedEventId(ev.eventId)}>
                          Open Event
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            const nextTitle = window.prompt('Rename event:', ev.title);
                            if (nextTitle) {
                              const next = renamePhotoEvent(events, ev.eventId, nextTitle);
                              setEvents(next);
                              await localDb.saveEvents(next);
                            }
                          }}
                        >
                          Rename
                        </button>
                        {ev.assetIds.length >= 4 && (
                          <button
                            className="btn btn-sm"
                            onClick={async () => {
                              const next = splitPhotoEvent(events, ev.eventId, Math.floor(ev.assetIds.length / 2));
                              setEvents(next);
                              await localDb.saveEvents(next);
                            }}
                          >
                            Split
                          </button>
                        )}
                        {idx < visible.length - 1 && (
                          <button
                            className="btn btn-sm"
                            onClick={async () => {
                              const next = mergePhotoEvents(events, visible[idx + 1]!.eventId, ev.eventId);
                              setEvents(next);
                              await localDb.saveEvents(next);
                            }}
                          >
                            Merge Next
                          </button>
                        )}
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            const next = excludePhotoEvent(events, ev.eventId, true);
                            setEvents(next);
                            await localDb.saveEvents(next);
                          }}
                        >
                          Exclude
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {clusters.length > 0 && (
              <div className="card">
                <h3 style={{ marginBottom: 8 }}>Duplicate & Burst Clusters ({clusters.length})</h3>
                <p className="micro" style={{ marginTop: 0 }}>
                  InstaCurate picks the sharpest shot per cluster and keeps all alternatives intact.
                </p>
                {clusters.map((c) => (
                  <div key={c.clusterId} className="row card-elevated" style={{ marginBottom: 8, padding: 10 }}>
                    {c.memberAssetIds.map((id) => {
                      const url = getThumbUrl(id);
                      const isBest = id === c.representativeAssetId;
                      return (
                        <div key={id} style={{ textAlign: 'center' }}>
                          {url && (
                            <img
                              src={url}
                              alt=""
                              style={{
                                width: 64,
                                height: 80,
                                objectFit: 'cover',
                                borderRadius: 8,
                                border: isBest ? '2px solid var(--accent)' : '1px solid var(--border)',
                              }}
                            />
                          )}
                          <div className="micro">{isBest ? 'Best Pick' : 'Alt'}</div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'drafts' && !showOnboarding && (
          <DraftWorkspace
            drafts={drafts}
            selectedDraftId={selectedDraftId}
            onSelectDraft={setSelectedDraftId}
            onUpdateDraft={async (updated) => {
              const next = drafts.map((d) => (d.draftId === updated.draftId ? updated : d));
              setDrafts(next);
              await localDb.saveDrafts([updated]);
            }}
            onRegenerateDrafts={() => runDraftGeneration(assets, analyses, clusters, selectedEvent)}
            onRecordFeedback={handleRecordFeedback}
            getThumbUrl={getThumbUrl}
            getSourceBlob={getSourceBlob}
            assets={assets}
            analyses={analyses}
            limitationNote={limitationNote}
            onExportCompleted={async (record, pubState: PublishingLifecycleState) => {
              const updatedExports = [record, ...exportHistory];
              setExportHistory(updatedExports);
              await localDb.saveExport(record);
              await localDb.savePublishingStatus({
                draftId: record.draftId,
                schemaVersion: CURRENT_SCHEMA_VERSION,
                state: pubState,
                exportedAt: record.exportedAt,
                confirmedPublishedAt: pubState === 'published_confirmed' ? Date.now() : undefined,
                exportedAssetIds: record.exportedAssetIds,
              });
              const updatedDrafts = drafts.map((d) =>
                d.draftId === record.draftId ? { ...d, approvalStatus: pubState, updatedAt: Date.now() } : d
              );
              setDrafts(updatedDrafts);
              await localDb.saveDrafts(updatedDrafts);
            }}
          />
        )}

        {activeTab === 'profile' && !showOnboarding && (
          <SettingsAndInsights
            settings={settings}
            onUpdateSettings={async (next) => {
              setSettings(next);
              await localDb.saveSettings(next);
            }}
            styleProfile={styleProfile}
            onUpdateStyleProfile={async (next) => {
              setStyleProfile(next);
              await localDb.saveStyleProfile(next);
            }}
            learnedPreference={learnedPref}
            onResetPersonalization={async () => {
              const reset = resetUserPreference();
              setLearnedPref(reset);
              await localDb.saveUserPreference(reset);
              setStatusBanner('Learned aesthetic weights reset to neutral defaults.');
            }}
            storageStats={storageStats}
            onClearThumbnails={async () => {
              await localDb.clearThumbnails();
              setThumbUrls((prev) => {
                for (const u of prev.values()) URL.revokeObjectURL(u);
                return new Map();
              });
              await refreshStorageStats();
              setStatusBanner('Thumbnail cache cleared. Original device photos untouched.');
            }}
            onWipeAllData={async () => {
              await localDb.wipeAllAnalysisAndMediaData();
              setAssets([]);
              setAnalyses(new Map());
              setClusters([]);
              setEvents([]);
              setDrafts([]);
              setThumbUrls((prev) => {
                for (const u of prev.values()) URL.revokeObjectURL(u);
                return new Map();
              });
              await refreshStorageStats();
              setStatusBanner('All local analysis & draft data deleted.');
            }}
            trendCatalog={trendCatalog}
            onRefreshTrends={async () => {
              if (!settings.allowOptionalNetwork) return;
              try {
                const resp = await fetch('/data/trends.json', { cache: 'no-store' });
                if (resp.ok) {
                  setTrendCatalog((await resp.json()) as TrendCatalogPayload);
                  setStatusBanner('Refreshed static trend catalog.');
                }
              } catch {
                setStatusBanner('Offline — using cached evergreen trend catalog.');
              }
            }}
            exportHistory={exportHistory}
            onEditAestheticProfile={() => setShowOnboarding(true)}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        {(
          [
            ['home', 'Home', HomeIcon],
            ['memories', 'Memories', MemoriesIcon],
            ['drafts', 'Drafts', DraftsIcon],
            ['profile', 'Profile', ProfileIcon],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            className={`nav-item ${activeTab === id ? 'active' : ''}`}
            onClick={() => {
              setShowOnboarding(false);
              setActiveTab(id);
            }}
          >
            <Icon size={20} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
};

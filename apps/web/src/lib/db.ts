import type {
  AnalysisJob,
  CacheEntry,
  CarouselDraft,
  DuplicateCluster,
  ExportRecord,
  FeedbackEvent,
  PhotoAnalysisResult,
  PhotoAssetReference,
  PhotoEvent,
  ProcessingMode,
  PublishingStatus,
  UserPreference,
  UserStyleProfile,
} from '@instacurate/shared-schemas';
import {
  createDefaultStyleProfile,
  createDefaultUserPreference,
} from '@instacurate/shared-schemas';
import { computeLruEvictions } from '@instacurate/shared-core';

const DB_NAME = 'instacurate_local_db';
const DB_VERSION = 1;
export const DEFAULT_CACHE_BUDGET_BYTES = 100 * 1024 * 1024; // 100 MB target

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  processingMode: ProcessingMode;
  allowOptionalNetwork: boolean;
  notificationsEnabled: boolean;
  neuralVisionEnabled: boolean;
  onboardingCompleted: boolean;
  cacheBudgetBytes: number;
  localReferenceAssetId?: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'system',
  processingMode: 'automatic',
  allowOptionalNetwork: true,
  notificationsEnabled: false,
  neuralVisionEnabled: false,
  onboardingCompleted: false,
  cacheBudgetBytes: DEFAULT_CACHE_BUDGET_BYTES,
};

export interface PersistedThumbnail {
  assetId: string;
  blob: Blob;
  sizeBytes: number;
  lastAccessedAt: number;
  createdAt: number;
}

interface StoredThumbnailRecord {
  assetId: string;
  bytes?: ArrayBuffer;
  mimeType?: string;
  blob?: Blob;
  sizeBytes: number;
  lastAccessedAt: number;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const stores = [
        'assets',
        'thumbnails',
        'analyses',
        'clusters',
        'events',
        'drafts',
        'exports',
        'publishing',
        'jobs',
        'feedback',
        'kv',
      ];
      for (const name of stores) {
        if (!db.objectStoreNames.contains(name)) {
          const keyPath =
            name === 'assets'
              ? 'id'
              : name === 'thumbnails' || name === 'analyses'
                ? 'assetId'
                : name === 'clusters'
                  ? 'clusterId'
                  : name === 'events'
                    ? 'eventId'
                    : name === 'drafts' || name === 'publishing'
                      ? 'draftId'
                      : name === 'exports'
                        ? 'exportId'
                        : name === 'jobs'
                          ? 'jobId'
                          : name === 'feedback'
                            ? 'feedbackId'
                            : 'key';
          db.createObjectStore(name, { keyPath });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function putManyInStore<T>(storeName: string, items: readonly T[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearStore(storeName: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getKv<T>(key: string, fallback: T): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readonly');
    const req = tx.objectStore('kv').get(key);
    req.onsuccess = () => {
      const rec = req.result as { key: string; value: T } | undefined;
      resolve(rec ? rec.value : fallback);
    };
    req.onerror = () => reject(req.error);
  });
}

async function putKv<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const localDb = {
  getAssets: () => getAllFromStore<PhotoAssetReference>('assets'),
  saveAssets: (items: PhotoAssetReference[]) => putManyInStore('assets', items),

  getThumbnails: async (): Promise<PersistedThumbnail[]> => {
    const records = await getAllFromStore<StoredThumbnailRecord>('thumbnails');
    return records
      .map((rec) => {
        const blob =
          rec.blob instanceof Blob
            ? rec.blob
            : rec.bytes
              ? new Blob([rec.bytes], { type: rec.mimeType || 'image/webp' })
              : null;
        if (!blob) return null;
        return {
          assetId: rec.assetId,
          blob,
          sizeBytes: rec.sizeBytes,
          lastAccessedAt: rec.lastAccessedAt,
          createdAt: rec.createdAt,
        };
      })
      .filter((item): item is PersistedThumbnail => item !== null);
  },
  saveThumbnail: async (thumb: PersistedThumbnail, pinnedIds: ReadonlySet<string>, budgetBytes: number) => {
    const bytes = await thumb.blob.arrayBuffer();
    const record: StoredThumbnailRecord = {
      assetId: thumb.assetId,
      bytes,
      mimeType: thumb.blob.type || 'image/webp',
      sizeBytes: thumb.sizeBytes,
      lastAccessedAt: thumb.lastAccessedAt,
      createdAt: thumb.createdAt,
    };
    const existing = await getAllFromStore<StoredThumbnailRecord>('thumbnails');
    const cacheEntries: CacheEntry[] = existing.map((t) => ({
      key: t.assetId,
      schemaVersion: 1,
      kind: 'thumbnail',
      sizeBytes: t.sizeBytes,
      lastAccessedAt: t.lastAccessedAt,
      createdAt: t.createdAt,
      pinned: pinnedIds.has(t.assetId),
    }));
    const { evictKeys } = computeLruEvictions(cacheEntries, budgetBytes, thumb.sizeBytes);
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('thumbnails', 'readwrite');
      const store = tx.objectStore('thumbnails');
      for (const k of evictKeys) store.delete(k);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
  clearThumbnails: () => clearStore('thumbnails'),

  getAnalyses: () => getAllFromStore<PhotoAnalysisResult>('analyses'),
  saveAnalyses: (items: PhotoAnalysisResult[]) => putManyInStore('analyses', items),
  clearAnalyses: () => clearStore('analyses'),

  getClusters: () => getAllFromStore<DuplicateCluster>('clusters'),
  saveClusters: async (items: DuplicateCluster[]) => {
    await clearStore('clusters');
    await putManyInStore('clusters', items);
  },

  getEvents: () => getAllFromStore<PhotoEvent>('events'),
  saveEvents: async (items: PhotoEvent[]) => {
    await clearStore('events');
    await putManyInStore('events', items);
  },

  getDrafts: () => getAllFromStore<CarouselDraft>('drafts'),
  saveDrafts: (items: CarouselDraft[]) => putManyInStore('drafts', items),
  replaceDrafts: async (items: CarouselDraft[]) => {
    await clearStore('drafts');
    await putManyInStore('drafts', items);
  },

  getExports: () => getAllFromStore<ExportRecord>('exports'),
  saveExport: (rec: ExportRecord) => putManyInStore('exports', [rec]),

  getPublishingStatuses: () => getAllFromStore<PublishingStatus>('publishing'),
  savePublishingStatus: (st: PublishingStatus) => putManyInStore('publishing', [st]),

  getJobs: () => getAllFromStore<AnalysisJob>('jobs'),
  saveJob: (job: AnalysisJob) => putManyInStore('jobs', [job]),

  getFeedback: () => getAllFromStore<FeedbackEvent>('feedback'),
  saveFeedback: (ev: FeedbackEvent) => putManyInStore('feedback', [ev]),

  getStyleProfile: () => getKv<UserStyleProfile>('styleProfile', createDefaultStyleProfile()),
  saveStyleProfile: (p: UserStyleProfile) => putKv('styleProfile', p),

  getUserPreference: () => getKv<UserPreference>('userPreference', createDefaultUserPreference()),
  saveUserPreference: (p: UserPreference) => putKv('userPreference', p),

  getSettings: () => getKv<AppSettings>('appSettings', DEFAULT_APP_SETTINGS),
  saveSettings: (s: AppSettings) => putKv('appSettings', s),

  getAllStorageStats: async () => {
    const [thumbs, analyses, drafts, exportsList] = await Promise.all([
      getAllFromStore<PersistedThumbnail>('thumbnails'),
      getAllFromStore<PhotoAnalysisResult>('analyses'),
      getAllFromStore<CarouselDraft>('drafts'),
      getAllFromStore<ExportRecord>('exports'),
    ]);
    const thumbnailBytes = thumbs.reduce((s, t) => s + t.sizeBytes, 0);
    const analysisBytes = new Blob([JSON.stringify(analyses)]).size;
    const draftBytes = new Blob([JSON.stringify(drafts)]).size;
    const exportMetaBytes = new Blob([JSON.stringify(exportsList)]).size;
    return {
      thumbnailCount: thumbs.length,
      thumbnailBytes,
      analysisBytes,
      draftBytes,
      exportMetaBytes,
      totalTrackedBytes: thumbnailBytes + analysisBytes + draftBytes + exportMetaBytes,
    };
  },

  wipeAllAnalysisAndMediaData: async () => {
    await Promise.all([
      clearStore('assets'),
      clearStore('thumbnails'),
      clearStore('analyses'),
      clearStore('clusters'),
      clearStore('events'),
      clearStore('drafts'),
      clearStore('jobs'),
    ]);
  },
};

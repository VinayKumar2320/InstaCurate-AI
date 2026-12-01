import type { AnalysisJob, CacheEntry, ProcessingMode } from '@instacurate/shared-schemas';
import { CURRENT_SCHEMA_VERSION } from '@instacurate/shared-schemas';

export interface DeviceEnvironmentState {
  batteryPercent: number;
  isCharging: boolean;
  thermalState: 'nominal' | 'fair' | 'serious' | 'critical';
  freeStorageMb: number;
  isOnline: boolean;
}

export function canRunJobUnderConstraints(
  job: AnalysisJob,
  mode: ProcessingMode,
  env: DeviceEnvironmentState
): { allowed: boolean; reason?: string } {
  if (job.status === 'cancelled' || job.status === 'completed') {
    return { allowed: false, reason: `Job is ${job.status}` };
  }
  if (env.thermalState === 'critical') {
    return { allowed: false, reason: 'Device thermal state critical — pausing analysis' };
  }
  if (env.freeStorageMb < 120 && job.type !== 'cache_cleanup') {
    return { allowed: false, reason: 'Low device storage (< 120 MB free)' };
  }
  if (mode === 'charging_only' && !env.isCharging) {
    return { allowed: false, reason: 'Waiting for charger (Charging Only mode)' };
  }
  if (mode === 'battery_saver' && !env.isCharging && env.batteryPercent < 35) {
    return { allowed: false, reason: 'Battery saver pause below 35%' };
  }
  if (!env.isCharging && env.batteryPercent < 15) {
    return { allowed: false, reason: 'Low battery (< 15%)' };
  }
  if (job.requiresCharging && !env.isCharging) {
    return { allowed: false, reason: 'Job requires charging' };
  }
  if (job.requiresNetwork && !env.isOnline) {
    return { allowed: false, reason: 'Offline — waiting for network' };
  }
  return { allowed: true };
}

export function createAnalysisJob(
  type: AnalysisJob['type'],
  totalItems: number,
  idempotencyKey: string,
  opts: Partial<Pick<AnalysisJob, 'priority' | 'requiresCharging' | 'requiresIdle' | 'requiresNetwork'>> = {}
): AnalysisJob {
  const now = Date.now();
  return {
    jobId: `job_${type}_${now}_${Math.random().toString(36).slice(2, 7)}`,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    type,
    priority: opts.priority ?? 5,
    status: 'queued',
    progress: 0,
    totalItems,
    processedItems: 0,
    retryCount: 0,
    idempotencyKey,
    requiresCharging: opts.requiresCharging ?? false,
    requiresIdle: opts.requiresIdle ?? false,
    requiresNetwork: opts.requiresNetwork ?? false,
    createdAt: now,
    updatedAt: now,
  };
}

export function advanceJobCheckpoint(
  job: AnalysisJob,
  processedItems: number,
  checkpointCursor?: string
): AnalysisJob {
  const clamped = Math.min(job.totalItems, Math.max(0, processedItems));
  const progress = job.totalItems > 0 ? clamped / job.totalItems : 1;
  const completed = clamped >= job.totalItems;
  return {
    ...job,
    status: completed ? 'completed' : 'running',
    processedItems: clamped,
    progress,
    checkpointCursor,
    updatedAt: Date.now(),
  };
}

export function computeLruEvictions(
  entries: readonly CacheEntry[],
  budgetBytes: number,
  incomingBytes = 0
): { evictKeys: string[]; retainedBytes: number; reclaimedBytes: number } {
  let totalBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0) + incomingBytes;
  if (totalBytes <= budgetBytes) {
    return { evictKeys: [], retainedBytes: totalBytes, reclaimedBytes: 0 };
  }

  // Never evict pinned entries (e.g., active draft derivatives / user essentials)
  const evictable = [...entries]
    .filter((e) => !e.pinned)
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  const evictKeys: string[] = [];
  let reclaimedBytes = 0;

  for (const entry of evictable) {
    if (totalBytes <= budgetBytes) break;
    evictKeys.push(entry.key);
    totalBytes -= entry.sizeBytes;
    reclaimedBytes += entry.sizeBytes;
  }

  return { evictKeys, retainedBytes: totalBytes, reclaimedBytes };
}

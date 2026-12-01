import type {
  EventCategory,
  GeoCoordinate,
  PhotoAnalysisResult,
  PhotoAssetReference,
  PhotoEvent,
} from '@instacurate/shared-schemas';
import { CURRENT_SCHEMA_VERSION } from '@instacurate/shared-schemas';

const EARTH_RADIUS_KM = 6371;
const MACRO_TIME_GAP_MS = 18 * 60 * 60 * 1000; // 18 hours separates trips/macro events
const SUB_TIME_GAP_MS = 90 * 60 * 1000; // 90 minutes separates nested scenes/stops
const MACRO_DISTANCE_KM = 40;
const SUB_DISTANCE_KM = 0.8;

export function haversineDistanceKm(a: GeoCoordinate, b: GeoCoordinate): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function computeCentroid(assets: readonly PhotoAssetReference[]): GeoCoordinate | undefined {
  const located = assets.filter((a): a is PhotoAssetReference & { location: GeoCoordinate } => Boolean(a.location));
  if (located.length === 0) return undefined;
  let lat = 0;
  let lon = 0;
  for (const a of located) {
    lat += a.location.latitude;
    lon += a.location.longitude;
  }
  return {
    latitude: lat / located.length,
    longitude: lon / located.length,
  };
}

function formatDateSpan(startMs: number, endMs: number): string {
  const s = new Date(startMs);
  const e = new Date(endMs);
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  const sStr = s.toLocaleDateString('en-US', opts);
  const eStr = e.toLocaleDateString('en-US', opts);
  return sStr === eStr ? sStr : `${sStr} – ${eStr}`;
}

function inferEventCategoryAndTitle(
  group: readonly PhotoAssetReference[],
  analyses: ReadonlyMap<string, PhotoAnalysisResult>,
  isSubEvent: boolean
): { category: EventCategory; title: string; confidence: number } {
  const start = group[0]?.createdAt ?? Date.now();
  const end = group[group.length - 1]?.createdAt ?? start;
  const spanHours = (end - start) / (60 * 60 * 1000);

  const catCounts = new Map<string, number>();
  for (const a of group) {
    const c = analyses.get(a.id)?.category ?? 'candid_moment';
    catCounts.set(c, (catCounts.get(c) ?? 0) + 1);
  }
  const countOf = (c: string) => catCounts.get(c) ?? 0;
  const n = Math.max(1, group.length);

  if (!isSubEvent && spanHours >= 60) {
    return { category: 'multi_day_vacation', title: `Multi-Day Trip (${formatDateSpan(start, end)})`, confidence: 0.85 };
  }
  if (!isSubEvent && spanHours >= 20) {
    return { category: 'weekend_trip', title: `Weekend Getaway (${formatDateSpan(start, end)})`, confidence: 0.78 };
  }
  if (countOf('food') / n >= 0.45) {
    return { category: 'restaurant', title: `Dining & Table (${formatDateSpan(start, end)})`, confidence: 0.74 };
  }
  if (countOf('night') / n >= 0.5 && n >= 4) {
    return { category: 'concert', title: `Evening Out (${formatDateSpan(start, end)})`, confidence: 0.65 };
  }
  if (countOf('group_photo') / n >= 0.4) {
    return { category: 'group_outing', title: `Group Outing (${formatDateSpan(start, end)})`, confidence: 0.72 };
  }
  if (countOf('solo_portrait') / n >= 0.6 && n >= 3) {
    return { category: 'solo_photoshoot', title: `Portrait Session (${formatDateSpan(start, end)})`, confidence: 0.7 };
  }
  if (countOf('landscape') + countOf('nature') + countOf('architecture') >= n * 0.6) {
    return { category: 'group_outing', title: `Scenic Walk (${formatDateSpan(start, end)})`, confidence: 0.68 };
  }
  return { category: 'everyday_moment', title: `Moments (${formatDateSpan(start, end)})`, confidence: 0.6 };
}

function splitByThreshold(
  sorted: readonly PhotoAssetReference[],
  timeGapMs: number,
  distKm: number
): PhotoAssetReference[][] {
  const clusters: PhotoAssetReference[][] = [];
  let current: PhotoAssetReference[] = [];
  let lastLocated: PhotoAssetReference | undefined;

  for (const asset of sorted) {
    if (current.length === 0) {
      current.push(asset);
      if (asset.location) lastLocated = asset;
      continue;
    }

    const prev = current[current.length - 1]!;
    const timeDiff = asset.createdAt - prev.createdAt;
    let geoJump = false;
    if (asset.location && lastLocated?.location) {
      geoJump = haversineDistanceKm(lastLocated.location, asset.location) > distKm;
    }

    if (timeDiff > timeGapMs || geoJump) {
      clusters.push(current);
      current = [asset];
      lastLocated = asset.location ? asset : undefined;
    } else {
      current.push(asset);
      if (asset.location) lastLocated = asset;
    }
  }

  if (current.length > 0) clusters.push(current);
  return clusters;
}

export function discoverEvents(
  assets: readonly PhotoAssetReference[],
  analyses: ReadonlyMap<string, PhotoAnalysisResult>,
  existingEvents: readonly PhotoEvent[] = []
): PhotoEvent[] {
  const preservedUserEvents = existingEvents.filter((e) => e.isUserEdited);
  const claimedAssetIds = new Set<string>();
  for (const ev of preservedUserEvents) {
    for (const id of ev.assetIds) claimedAssetIds.add(id);
  }

  const eligible = assets
    .filter((a) => {
      if (claimedAssetIds.has(a.id)) return false;
      const res = analyses.get(a.id);
      return !res || !res.stage1Excluded || res.userRecovered;
    })
    .sort((a, b) => a.createdAt - b.createdAt);

  if (eligible.length === 0) return preservedUserEvents;

  const macroGroups = splitByThreshold(eligible, MACRO_TIME_GAP_MS, MACRO_DISTANCE_KM);
  const generated: PhotoEvent[] = [];

  macroGroups.forEach((group, mIdx) => {
    const startTime = group[0]!.createdAt;
    const endTime = group[group.length - 1]!.createdAt;
    const macroId = `evt_${startTime}_${mIdx + 1}`;
    const info = inferEventCategoryAndTitle(group, analyses, false);
    const subGroups = splitByThreshold(group, SUB_TIME_GAP_MS, SUB_DISTANCE_KM);
    const childIds: string[] = [];

    if (subGroups.length > 1 && group.length >= 6) {
      subGroups.forEach((sub, sIdx) => {
        if (sub.length < 2) return;
        const subId = `${macroId}_sub_${sIdx + 1}`;
        const subInfo = inferEventCategoryAndTitle(sub, analyses, true);
        childIds.push(subId);
        generated.push({
          eventId: subId,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          title: subInfo.title,
          category: subInfo.category,
          startTime: sub[0]!.createdAt,
          endTime: sub[sub.length - 1]!.createdAt,
          assetIds: sub.map((a) => a.id),
          coverAssetId: sub[0]?.id,
          parentEventId: macroId,
          childEventIds: [],
          centroidLocation: computeCentroid(sub),
          confidence: subInfo.confidence,
          isUserEdited: false,
          isExcluded: false,
        });
      });
    }

    generated.push({
      eventId: macroId,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      title: info.title,
      category: info.category,
      startTime,
      endTime,
      assetIds: group.map((a) => a.id),
      coverAssetId: group[0]?.id,
      childEventIds: childIds,
      centroidLocation: computeCentroid(group),
      confidence: info.confidence,
      isUserEdited: false,
      isExcluded: false,
    });
  });

  return [...preservedUserEvents, ...generated].sort((a, b) => b.endTime - a.endTime);
}

export function renamePhotoEvent(events: PhotoEvent[], eventId: string, newTitle: string): PhotoEvent[] {
  return events.map((ev) =>
    ev.eventId === eventId ? { ...ev, title: newTitle.trim() || ev.title, isUserEdited: true } : ev
  );
}

export function excludePhotoEvent(events: PhotoEvent[], eventId: string, excluded = true): PhotoEvent[] {
  return events.map((ev) => (ev.eventId === eventId ? { ...ev, isExcluded: excluded, isUserEdited: true } : ev));
}

export function mergePhotoEvents(
  events: PhotoEvent[],
  sourceEventId: string,
  targetEventId: string,
  mergedTitle?: string
): PhotoEvent[] {
  const source = events.find((e) => e.eventId === sourceEventId);
  const target = events.find((e) => e.eventId === targetEventId);
  if (!source || !target || sourceEventId === targetEventId) return events;

  const combinedAssetIds = Array.from(new Set([...target.assetIds, ...source.assetIds]));
  const merged: PhotoEvent = {
    ...target,
    title: mergedTitle?.trim() || target.title,
    startTime: Math.min(target.startTime, source.startTime),
    endTime: Math.max(target.endTime, source.endTime),
    assetIds: combinedAssetIds,
    isUserEdited: true,
  };

  return events
    .filter((e) => e.eventId !== sourceEventId)
    .map((e) => (e.eventId === targetEventId ? merged : e));
}

export function splitPhotoEvent(
  events: PhotoEvent[],
  eventId: string,
  splitAtAssetIndex: number,
  secondTitle = 'Split Event'
): PhotoEvent[] {
  const ev = events.find((e) => e.eventId === eventId);
  if (!ev || splitAtAssetIndex <= 0 || splitAtAssetIndex >= ev.assetIds.length) return events;

  const firstAssets = ev.assetIds.slice(0, splitAtAssetIndex);
  const secondAssets = ev.assetIds.slice(splitAtAssetIndex);

  const updatedFirst: PhotoEvent = {
    ...ev,
    assetIds: firstAssets,
    isUserEdited: true,
  };
  const newSecond: PhotoEvent = {
    ...ev,
    eventId: `${ev.eventId}_split_${Date.now()}`,
    title: secondTitle,
    assetIds: secondAssets,
    coverAssetId: secondAssets[0],
    childEventIds: [],
    isUserEdited: true,
  };

  return events.flatMap((e) => (e.eventId === eventId ? [updatedFirst, newSecond] : [e]));
}

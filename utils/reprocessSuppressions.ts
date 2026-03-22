import type { DocumentData, ManualSignal, TimelineEvent } from '../types';
import { normalizeRegistryKey } from './entityRegistryUtils';

export function manualSignalSuppressionKey(s: ManualSignal): string {
  return `${s.category}|${normalizeRegistryKey(s.value || '')}`;
}

export function timelineSuppressionKey(ev: Pick<TimelineEvent, 'date' | 'event'>): string {
  return normalizeRegistryKey(`${(ev.date || '').trim()}|${(ev.event || '').trim()}`);
}

export function locationNameSuppressionKey(name: string): string {
  return normalizeRegistryKey(name);
}

export function entityPairSuppressionKey(entity: { name: string; type: string }): string {
  const category: ManualSignal['category'] = entity.type === 'Person' ? 'Person' : 'Entity';
  return `${category}|${normalizeRegistryKey(entity.name)}`;
}

function mergeKeyArrays(
  a: string[] | undefined,
  b: string[] | undefined
): string[] | undefined {
  const out = [...new Set([...(a ?? []), ...(b ?? [])])];
  return out.length ? out : undefined;
}

export function mergeSuppressionState(
  current: DocumentData['reprocessSuppressions'] | undefined,
  patch: Partial<DocumentData['reprocessSuppressions']>
): DocumentData['reprocessSuppressions'] | undefined {
  const merged: DocumentData['reprocessSuppressions'] = {
    signalKeys: mergeKeyArrays(current?.signalKeys, patch.signalKeys),
    locationKeys: mergeKeyArrays(current?.locationKeys, patch.locationKeys),
    timelineKeys: mergeKeyArrays(current?.timelineKeys, patch.timelineKeys),
  };
  if (!merged.signalKeys?.length) delete merged.signalKeys;
  if (!merged.locationKeys?.length) delete merged.locationKeys;
  if (!merged.timelineKeys?.length) delete merged.timelineKeys;
  return Object.keys(merged).length ? merged : undefined;
}

/** After user removes any manual signal (all categories). */
export function suppressionsAfterRemovingSignal(
  current: DocumentData['reprocessSuppressions'],
  signal: ManualSignal
): DocumentData['reprocessSuppressions'] {
  const patch: DocumentData['reprocessSuppressions'] = {
    signalKeys: [manualSignalSuppressionKey(signal)],
  };
  if (signal.category === 'Location' && normalizeRegistryKey(signal.value || '')) {
    patch.locationKeys = [locationNameSuppressionKey(signal.value)];
  }
  return mergeSuppressionState(current, patch);
}

/** After user removes a timeline row. */
export function suppressionsAfterRemovingTimelineEvent(
  current: DocumentData['reprocessSuppressions'],
  ev: Pick<TimelineEvent, 'date' | 'event'>
): DocumentData['reprocessSuppressions'] {
  return mergeSuppressionState(current, { timelineKeys: [timelineSuppressionKey(ev)] });
}

/** After user removes an extracted map pin (doc.locations only — does not block manual Location signals). */
export function suppressionsAfterRemovingExtractedLocation(
  current: DocumentData['reprocessSuppressions'],
  name: string
): DocumentData['reprocessSuppressions'] {
  const nk = normalizeRegistryKey(name);
  if (!nk) return current;
  return mergeSuppressionState(current, { locationKeys: [nk] });
}

/** After user removes a tagged Location signal from the Reader locations list. */
export function suppressionsAfterRemovingTaggedLocation(
  current: DocumentData['reprocessSuppressions'],
  name: string
): DocumentData['reprocessSuppressions'] {
  const nk = normalizeRegistryKey(name);
  if (!nk) return current;
  return mergeSuppressionState(current, {
    locationKeys: [nk],
    signalKeys: [`Location|${nk}`],
  });
}

export function suppressionSetsFromDoc(doc: DocumentData): {
  signalKeys: Set<string>;
  locationKeys: Set<string>;
  timelineKeys: Set<string>;
} {
  const s = doc.reprocessSuppressions;
  return {
    signalKeys: new Set(s?.signalKeys ?? []),
    locationKeys: new Set(s?.locationKeys ?? []),
    timelineKeys: new Set(s?.timelineKeys ?? []),
  };
}

export function filterEntitiesWithSuppressions<T extends { name: string; type: string }>(
  entities: T[],
  suppressedSignals: Set<string>
): T[] {
  return entities.filter((e) => !suppressedSignals.has(entityPairSuppressionKey(e)));
}

export function filterLocationsWithSuppressions<T extends { name: string }>(
  locs: T[],
  suppressedLocations: Set<string>
): T[] {
  return locs.filter((l) => !suppressedLocations.has(locationNameSuppressionKey(l.name)));
}

export function filterTimelineWithSuppressions<T extends Pick<TimelineEvent, 'date' | 'event'>>(
  events: T[],
  suppressedTimeline: Set<string>
): T[] {
  return events.filter((e) => !suppressedTimeline.has(timelineSuppressionKey(e)));
}

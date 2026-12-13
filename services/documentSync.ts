import type { DocumentData } from '../types';

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Fingerprint a document without rewriting unchanged page images. */
export function documentSyncKey(doc: DocumentData): string {
  const { pagePreviews, ...rest } = doc;
  const previewKey = (pagePreviews || [])
    .map((preview) => `${preview.length}:${preview.slice(0, 24)}:${preview.slice(-24)}`)
    .join('|');
  return `${stableStringify(rest)}|previews:${previewKey}`;
}

export function signatureMap(docs: DocumentData[]): Map<string, string> {
  return new Map(docs.map((doc) => [doc.id, documentSyncKey(doc)]));
}

/**
 * Docs to write and ids to remove. An empty next list does not delete the vault;
 * that matches the old guard against wiping a populated store with [].
 */
export function planDocumentSync(
  previous: Map<string, string>,
  next: DocumentData[]
): { upserts: DocumentData[]; deleteIds: string[] } {
  const nextIds = new Set(next.map((doc) => doc.id));
  const upserts = next.filter((doc) => previous.get(doc.id) !== documentSyncKey(doc));
  const deleteIds = next.length === 0 ? [] : [...previous.keys()].filter((id) => !nextIds.has(id));
  return { upserts, deleteIds };
}

/** Apply a plan to an in-memory store. The result is what a refresh should read back. */
export function applyDocumentSync(
  stored: Map<string, DocumentData>,
  previous: Map<string, string>,
  next: DocumentData[]
): DocumentData[] {
  const plan = planDocumentSync(previous, next);
  for (const id of plan.deleteIds) stored.delete(id);
  for (const doc of plan.upserts) stored.set(doc.id, doc);
  return [...stored.values()];
}

import type { DocumentData, Entity } from '../types';

/** Map free-form extractor labels onto the vault entity union. */
export function normalizeDocEntities(entities: { name: string; type: string }[] | undefined | null): Entity[] {
  return (entities || []).map((entity) => {
    const rawType = (entity.type || '').toLowerCase();
    let type: Entity['type'] = 'Other';
    if (rawType === 'person') type = 'Person';
    else if (rawType === 'org' || rawType === 'organization' || rawType === 'entity' || rawType === 'company') type = 'Org';
    else if (rawType === 'gov' || rawType === 'government') type = 'Gov';
    else if (rawType === 'object' || rawType === 'document') type = 'Object';
    return { name: entity.name, type };
  });
}

/**
 * A document left in `processing` across a reload has no live worker.
 * Restore it to complete when any extracted content exists, otherwise pending.
 */
export function recoverStaleProcessingDoc(doc: DocumentData): DocumentData {
  if (doc.status !== 'processing') return doc;
  const hasRecoveredContent = Boolean(doc.textContent?.trim()) || (doc.pagePreviews?.length ?? 0) > 0 || doc.hasAiAnalysis;
  return {
    ...doc,
    status: hasRecoveredContent ? 'complete' : 'pending',
    ocrProgress: hasRecoveredContent ? 100 : 0,
  };
}

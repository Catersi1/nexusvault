import type { WorkspaceDoc } from '../types'

/**
 * The extracted data of one document, grouped for reading. Kept out of the component so the grouping
 * is testable and the reader stays a thin render over it.
 */
export function extractionGroups(doc: WorkspaceDoc): [string, string[]][] {
  const ex = doc.extraction
  return [
    ['People', ex?.people ?? []],
    ['Organizations', ex?.organizations ?? []],
    ['Places', ex?.places ?? []],
    ['Dates', ex?.dates ?? []],
    ['Amounts', ex?.amounts ?? []],
    ['Key values', (ex?.keyValues ?? []).map((kv) => `${kv.key}: ${kv.value}`)],
    ['Action items', ex?.actionItems ?? []],
  ]
}

/** Groups that actually hold something, so the panel can be hidden when there is nothing to show. */
export function nonEmptyGroups(doc: WorkspaceDoc): [string, string[]][] {
  return extractionGroups(doc).filter(([, items]) => items.length > 0)
}

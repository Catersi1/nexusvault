import type { DocumentData } from '../types';

/** Text the library search matches. Page images are not included. */
export function documentSearchText(doc: DocumentData): string {
  const parts = [
    doc.title,
    doc.docCategory,
    doc.textContent,
    doc.translatedText,
    doc.manualSummary,
    doc.author,
    doc.publisher,
    ...(doc.entities || []).map((entity) => entity.name),
    ...(doc.locations || []).map((location) => location.name),
    ...(doc.manualSignals || []).map((signal) => signal.value),
  ];
  return parts.filter((part) => part && part.trim()).join('\n').toLowerCase();
}

/**
 * Library filter. A vault number (#42 or 42) still selects that row when it exists.
 * Other queries match title, category, extracted text, and entity names.
 */
export function filterVaultDocuments(docs: DocumentData[], rawQuery: string): DocumentData[] {
  const raw = rawQuery.trim();
  const q = raw.toLowerCase();
  if (!q) return docs;

  const numericOnly = raw.replace(/^#\s*/, '').trim();
  if (/^\d+$/.test(numericOnly)) {
    const n = parseInt(numericOnly, 10);
    if (n >= 1 && n <= docs.length) {
      const doc = docs[n - 1];
      return doc ? [doc] : [];
    }
  }

  return docs.filter((doc) => documentSearchText(doc).includes(q));
}

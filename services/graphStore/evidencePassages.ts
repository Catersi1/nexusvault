import type { DocumentData } from '../../types';

/** A short window of document text around a name. */
export function excerptAround(text: string, needle: string, radius = 90): string | null {
  const source = text || '';
  const target = needle.trim();
  if (!target) return null;
  const index = source.toLowerCase().indexOf(target.toLowerCase());
  if (index < 0) return null;
  const start = Math.max(0, index - radius);
  const end = Math.min(source.length, index + target.length + radius);
  const slice = source.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${slice}${end < source.length ? '…' : ''}`;
}

export type EvidencePassage = { docId: string; title: string; passage: string };

/** Passages that mention a name, including any saved aliases. */
export function evidencePassages(documents: DocumentData[], name: string, aliases: string[] = []): EvidencePassage[] {
  const needles = [name, ...aliases].map((item) => item.trim()).filter((item) => item.length >= 2);
  const found: EvidencePassage[] = [];
  for (const doc of documents) {
    const text = doc.textContent || '';
    const passage = needles.map((needle) => excerptAround(text, needle)).find((item) => item) || null;
    if (!passage) continue;
    found.push({ docId: doc.id, title: doc.title, passage });
  }
  return found;
}

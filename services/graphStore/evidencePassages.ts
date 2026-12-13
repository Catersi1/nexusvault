import type { DocumentData } from '../../types';
import { indexOfWholeName } from './cooccurrence';

export type TextSpan = { passage: string; start: number; end: number };

/** A short window of the original document around a whole name. The passage is an exact slice. */
export function excerptAround(text: string, needle: string, radius = 90): TextSpan | null {
  const source = text || '';
  const target = needle.trim();
  const index = indexOfWholeName(source, target);
  if (index < 0) return null;
  const start = Math.max(0, index - radius);
  const end = Math.min(source.length, index + target.length + radius);
  const passage = source.slice(start, end);
  return { passage, start, end };
}

export type EvidencePassage = { docId: string; title: string; passage: string; start: number; end: number };

/** Passages that mention a name, including any saved aliases. */
export function evidencePassages(documents: DocumentData[], name: string, aliases: string[] = []): EvidencePassage[] {
  const needles = [name, ...aliases].map((item) => item.trim()).filter((item) => item.length >= 2);
  const found: EvidencePassage[] = [];
  for (const doc of documents) {
    const text = doc.textContent || '';
    const span = needles.map((needle) => excerptAround(text, needle)).find((item) => item) || null;
    if (!span) continue;
    found.push({ docId: doc.id, title: doc.title, passage: span.passage, start: span.start, end: span.end });
  }
  return found;
}

import type { DocumentData } from '../types';

export type TypedRelation = {
  source: string;
  target: string;
  type: string;
  evidence?: string;
};

/** Documents with extracted text, preferring those that already have entities. */
export function documentsForTypedRelations(docs: DocumentData[], limit = 3): DocumentData[] {
  return docs
    .map((doc, index) => ({ doc, index, text: (doc.textContent || '').trim() }))
    .filter((row) => row.text.length > 0)
    .sort((a, b) => (b.doc.entities?.length || 0) - (a.doc.entities?.length || 0) || a.index - b.index)
    .slice(0, limit)
    .map((row) => row.doc);
}

export function namesForRelationPrompt(doc: DocumentData): string[] {
  const names = [
    ...(doc.entities || []).map((entity) => entity.name),
    doc.author,
    doc.publisher,
  ];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of names) {
    const trimmed = (name || '').trim();
    const key = trimmed.toLowerCase();
    if (trimmed.length < 2 || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= 12) break;
  }
  return result;
}

export function buildTypedRelationPrompt(title: string, text: string, names: string[]): string {
  const known = names.length > 0 ? `Known names: ${names.join(', ')}.` : 'No names were pre-extracted.';
  return [
    'Extract relationships between people and organizations from this document.',
    'Reply with a JSON array only. Each object has "source", "target", "type", and "evidence".',
    'Use type values such as employed_by, appointed, member_of, supervised, reported, or funded.',
    'Use names as they appear in the document. If none are supported, return [].',
    known,
    '',
    `Document: ${title}`,
    text.slice(0, 1500),
  ].join('\n');
}

export function parseTypedRelations(raw: string): TypedRelation[] {
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (start < 0 || end < start) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item): item is Record<string, unknown> => item != null && typeof item === 'object')
    .map((item) => ({
      source: String(item.source ?? '').trim(),
      target: String(item.target ?? '').trim(),
      type: String(item.type ?? 'related').trim() || 'related',
      evidence: typeof item.evidence === 'string' ? item.evidence.trim().slice(0, 300) : undefined,
    }))
    .filter((relation) => relation.source.length >= 2 && relation.target.length >= 2 && relation.source.toLowerCase() !== relation.target.toLowerCase());
}

export async function extractTypedRelationsWithChat(
  doc: DocumentData,
  chat: (prompt: string) => Promise<string>
): Promise<TypedRelation[]> {
  const names = namesForRelationPrompt(doc);
  const prompt = buildTypedRelationPrompt(doc.title, doc.textContent || '', names);
  return parseTypedRelations(await chat(prompt));
}

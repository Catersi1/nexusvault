import type { GraphInstance, GraphNodeAttributes, SerializedGraphState } from '../GraphService';
import { createGraph, deserializeGraph, serializeGraph } from '../GraphService';
import { normalizeEntityKey } from './entityAliases';
export type TitleTag = {
  title: string;
  source: 'user' | 'rule';
  confidence: number;
  docId?: string;
  date?: string;
  evidence?: string;
};

export const BUILTIN_TITLES = [
  'vice president',
  'president',
  'author',
  'director',
  'senator',
  'minister',
  'secretary',
  'governor',
  'mayor',
  'professor',
  'chairman',
  'chair',
  'editor',
  'publisher',
  'judge',
  'ambassador',
  'founder',
];

function boundary(char: string): boolean {
  return char === '' || !/[a-z0-9]/i.test(char);
}

function findPhrase(text: string, phrase: string): number[] {
  const source = text.toLowerCase();
  const needle = phrase.trim().toLowerCase();
  if (needle.length < 3) return [];
  const hits: number[] = [];
  let from = 0;
  while (from < source.length) {
    const index = source.indexOf(needle, from);
    if (index < 0) break;
    const before = index === 0 ? '' : source[index - 1];
    const after = source[index + needle.length] || '';
    if (boundary(before) && boundary(after)) hits.push(index);
    from = index + needle.length;
  }
  return hits;
}

/** Title, then an optional colon or comma, then the person's full name. */
function findTitleBeforeName(text: string, title: string, person: string): number[] {
  const source = text.toLowerCase();
  const titleNeedle = title.trim().toLowerCase();
  const personNeedle = person.trim().toLowerCase();
  if (titleNeedle.length < 3 || personNeedle.length < 3) return [];
  const hits: number[] = [];
  let from = 0;
  while (from < source.length) {
    const index = source.indexOf(titleNeedle, from);
    if (index < 0) break;
    const before = index === 0 ? '' : source[index - 1];
    let cursor = index + titleNeedle.length;
    if (!boundary(before)) {
      from = cursor;
      continue;
    }
    if (source[cursor] === ':' || source[cursor] === ',') cursor += 1;
    if (source[cursor] !== ' ' && source[cursor] !== '\n') {
      from = index + titleNeedle.length;
      continue;
    }
    while (source[cursor] === ' ' || source[cursor] === '\n') cursor += 1;
    if (!source.startsWith(personNeedle, cursor) || !boundary(source[cursor + personNeedle.length] || '')) {
      from = index + titleNeedle.length;
      continue;
    }
    hits.push(index);
    from = cursor + personNeedle.length;
  }
  return hits;
}

function sentenceAt(text: string, index: number): { start: number; end: number; evidence: string } {
  let start = 0;
  for (let i = index; i >= 0; i -= 1) {
    if ('.!?'.includes(text[i]) && i < index) {
      const word = (text.slice(0, i).match(/[A-Za-z]+$/) || [''])[0];
      if (word.length === 1 || /^[A-Z]{2,3}$/.test(word)) continue;
      start = i + 1;
      break;
    }
  }
  while (text[start] === ' ' || text[start] === '\n') start += 1;
  let end = text.length;
  for (let i = index; i < text.length; i += 1) {
    if ('.!?'.includes(text[i])) {
      const word = (text.slice(0, i).match(/[A-Za-z]+$/) || [''])[0];
      if (word.length === 1 || /^[A-Z]{2,3}$/.test(word)) continue;
      end = i + 1;
      break;
    }
  }
  return { start, end, evidence: text.slice(start, end) };
}

export type TitleMention = {
  person: string;
  title: string;
  evidence: string;
  start: number;
  end: number;
  confidence: number;
};

/** A title counts only when it is the word or phrase immediately beside that person's full name. */
export function detectTitleMentions(text: string, people: string[], titles: string[]): TitleMention[] {
  const lexicon = [...new Set(titles.map((title) => title.trim()).filter((title) => title.length >= 3))];
  lexicon.sort((a, b) => b.length - a.length);
  const names = [...people].filter((name) => name.trim().length >= 3).sort((a, b) => b.length - a.length);
  const found: TitleMention[] = [];
  const seen = new Set<string>();
  for (const person of names) {
    for (const title of lexicon) {
      const display = title.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
      const before = findTitleBeforeName(text, title, person);
      const after = findPhrase(text, `${person}, ${title}`);
      for (const index of before) {
        const span = sentenceAt(text, index);
        const key = `${normalizeEntityKey(person)}|${title.toLowerCase()}|${span.start}`;
        if (seen.has(key)) continue;
        if (!span.evidence.toLowerCase().includes(person.toLowerCase())) continue;
        seen.add(key);
        found.push({ person, title: display, evidence: span.evidence, start: span.start, end: span.end, confidence: 0.84 });
      }
      for (const index of after) {
        const span = sentenceAt(text, index);
        const key = `${normalizeEntityKey(person)}|${title.toLowerCase()}|${span.start}`;
        if (seen.has(key)) continue;
        if (!span.evidence.toLowerCase().includes(person.toLowerCase())) continue;
        seen.add(key);
        found.push({ person, title: display, evidence: span.evidence, start: span.start, end: span.end, confidence: 0.8 });
      }
    }
  }
  return found;
}

function readRejected(graph: GraphInstance): string[] {
  const raw = graph.getAttribute('rejectedTitleTags');
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
}

function rejectKey(person: string, title: string): string {
  return `${normalizeEntityKey(person)}|${title.trim().toLowerCase()}`;
}

function findPersonNode(graph: GraphInstance, person: string): string | undefined {
  const key = normalizeEntityKey(person);
  let found: string | undefined;
  graph.forEachNode((id, attrs) => {
    if (found) return;
    const names = [attrs.label || '', ...(attrs.aliases || [])];
    if (names.some((name) => normalizeEntityKey(name) === key)) found = id;
  });
  return found;
}

export function titlesOnPerson(graph: GraphInstance, person: string): TitleTag[] {
  const id = findPersonNode(graph, person);
  if (!id) return [];
  return [...(graph.getNodeAttribute(id, 'titleTags') || [])];
}

export function knownTitles(graph: GraphInstance): string[] {
  const used = new Set<string>(BUILTIN_TITLES);
  graph.forEachNode((_id, attrs) => {
    for (const tag of attrs.titleTags || []) used.add(tag.title);
  });
  return [...used].sort((a, b) => a.localeCompare(b));
}

function addTag(graph: GraphInstance, person: string, tag: TitleTag): void {
  let id = findPersonNode(graph, person);
  if (!id) {
    id = normalizeEntityKey(person).replace(/\s+/g, '_').slice(0, 120);
    if (!graph.hasNode(id)) {
      graph.addNode(id, { label: person.trim(), type: 'Person', titleTags: [] });
    }
  }
  const current = graph.getNodeAttribute(id, 'titleTags') || [];
  if (current.some((item) => item.title.toLowerCase() === tag.title.toLowerCase())) return;
  const rejected = new Set(readRejected(graph));
  rejected.delete(rejectKey(person, tag.title));
  graph.setAttribute('rejectedTitleTags', [...rejected]);
  graph.setNodeAttribute(id, 'titleTags', [...current, tag]);
}

export function assignTitleTag(
  serialized: SerializedGraphState | null,
  person: string,
  title: string,
  detail: { docId?: string; date?: string } = {}
): SerializedGraphState {
  const graph = deserializeGraph(serialized) ?? createGraph();
  const clean = title.trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || !person.trim()) return serializeGraph(graph);
  addTag(graph, person, {
    title: clean,
    source: 'user',
    confidence: 1,
    docId: detail.docId,
    date: detail.date,
  });
  return serializeGraph(graph);
}

export function removeTitleTag(
  serialized: SerializedGraphState | null,
  person: string,
  title: string
): SerializedGraphState {
  const graph = deserializeGraph(serialized) ?? createGraph();
  const id = findPersonNode(graph, person);
  if (!id) return serializeGraph(graph);
  const current = graph.getNodeAttribute(id, 'titleTags') || [];
  graph.setNodeAttribute(id, 'titleTags', current.filter((tag) => tag.title.toLowerCase() !== title.trim().toLowerCase()));
  graph.setAttribute('rejectedTitleTags', [...readRejected(graph), rejectKey(person, title)]);
  return serializeGraph(graph);
}

export function updateTitleTag(
  serialized: SerializedGraphState | null,
  person: string,
  from: string,
  to: string
): SerializedGraphState {
  const graph = deserializeGraph(serialized) ?? createGraph();
  const id = findPersonNode(graph, person);
  if (!id) return serializeGraph(graph);
  const next = to.trim().replace(/\s+/g, ' ');
  if (next.length < 2) return serializeGraph(graph);
  const current = graph.getNodeAttribute(id, 'titleTags') || [];
  graph.setNodeAttribute(id, 'titleTags', current.map((tag) => (
    tag.title.toLowerCase() === from.trim().toLowerCase()
      ? { ...tag, title: next, source: 'user' as const, confidence: 1 }
      : tag
  )));
  graph.setAttribute('rejectedTitleTags', [...readRejected(graph), rejectKey(person, from)]);
  return serializeGraph(graph);
}

/** Apply titles that sit beside a known person. A removed pair is not applied again. */
export function applyAutomaticTitleTags(graph: GraphInstance, texts: Array<{ id: string; date?: string; text: string }>): void {
  const people: string[] = [];
  graph.forEachNode((_id, attrs) => {
    if ((attrs.type || 'Person') === 'Person' && attrs.label) {
      people.push(attrs.label);
      people.push(...(attrs.aliases || []));
    }
  });
  const titles = knownTitles(graph);
  const rejected = new Set(readRejected(graph));
  for (const doc of texts) {
    for (const mention of detectTitleMentions(doc.text, people, titles)) {
      const key = rejectKey(mention.person, mention.title);
      if (rejected.has(key)) continue;
      const id = findPersonNode(graph, mention.person);
      if (!id) continue;
      const current = graph.getNodeAttribute(id, 'titleTags') || [];
      if (current.some((tag) => tag.title.toLowerCase() === mention.title.toLowerCase())) continue;
      graph.setNodeAttribute(id, 'titleTags', [...current, {
        title: mention.title,
        source: 'rule',
        confidence: mention.confidence,
        docId: doc.id,
        date: doc.date,
        evidence: mention.evidence,
      }]);
    }
  }
}

export function readTitleTags(serialized: SerializedGraphState | null, person: string): TitleTag[] {
  const graph = deserializeGraph(serialized);
  if (!graph) return [];
  return titlesOnPerson(graph, person);
}

export function readKnownTitles(serialized: SerializedGraphState | null): string[] {
  const graph = deserializeGraph(serialized);
  return graph ? knownTitles(graph) : [...BUILTIN_TITLES].sort((a, b) => a.localeCompare(b));
}

import type { DocumentData, ForensicRelationship } from '../../types';
import {
  createGraph,
  deserializeGraph,
  serializeGraph,
  type GraphInstance,
  type SerializedGraphState,
} from '../GraphService';
import { indexOfWholeName, sentencesContaining } from './cooccurrence';
import { normalizeEntityKey } from './entityAliases';
import { readTitleTags } from './titleTags';

export type ReviewStatus = 'reviewed' | 'flagged';

export type ReviewItem = {
  id: string;
  kind: 'document' | 'mention' | 'link' | 'timeline' | 'alias' | 'title';
  heading: string;
  body: string;
  docId?: string;
};

function personNodeId(graph: GraphInstance, person: string): string | undefined {
  const key = normalizeEntityKey(person);
  let found: string | undefined;
  graph.forEachNode((id, attrs) => {
    if (found) return;
    const names = [attrs.label || '', ...(attrs.aliases || [])];
    if (names.some((name) => normalizeEntityKey(name) === key)) found = id;
  });
  return found;
}

function namesFor(graph: GraphInstance | null, person: string): string[] {
  const names = new Set<string>([person.trim()]);
  if (graph) {
    const id = personNodeId(graph, person);
    if (id) {
      const attrs = graph.getNodeAttributes(id);
      names.add(attrs.label || '');
      for (const alias of attrs.aliases || []) names.add(alias);
    }
  }
  return [...names].map((name) => name.trim()).filter((name) => name.length >= 2);
}

function touches(names: string[], value: string | undefined): boolean {
  return names.some((name) => indexOfWholeName(value || '', name) >= 0);
}

/** Documents, exact sentences, links, dates, aliases, and titles for one profile. */
export function buildLevel2Items(
  documents: Pick<DocumentData, 'id' | 'title' | 'date' | 'textContent' | 'entities' | 'author' | 'publisher' | 'timeline'>[],
  serialized: SerializedGraphState | null,
  person: string,
  relationships: Pick<ForensicRelationship, 'id' | 'targetName' | 'type' | 'notes'>[] = []
): ReviewItem[] {
  const graph = deserializeGraph(serialized);
  const names = namesFor(graph, person);
  const items: ReviewItem[] = [];

  for (const doc of documents) {
    const sentences = sentencesContaining(doc.textContent || '', names);
    const named =
      sentences.length > 0 ||
      (doc.entities || []).some((entity) => names.some((name) => normalizeEntityKey(entity.name) === normalizeEntityKey(name))) ||
      touches(names, doc.author) ||
      touches(names, doc.publisher);
    if (named) {
      const roles = [doc.date, touches(names, doc.author) ? 'author' : '', touches(names, doc.publisher) ? 'publisher' : ''].filter(Boolean);
      items.push({
        id: `document:${doc.id}`,
        kind: 'document',
        heading: doc.title || doc.id,
        body: roles.join(' · '),
        docId: doc.id,
      });
    }
    for (const hit of sentences) {
      items.push({
        id: `mention:${doc.id}:${hit.start}`,
        kind: 'mention',
        heading: doc.title || doc.id,
        body: hit.sentence,
        docId: doc.id,
      });
    }
    for (const event of doc.timeline || []) {
      if (!touches(names, event.event) && !touches(names, event.location)) continue;
      items.push({
        id: `timeline:${doc.id}:${event.id}`,
        kind: 'timeline',
        heading: event.date || 'Undated',
        body: event.event,
        docId: doc.id,
      });
    }
  }

  if (graph) {
    const id = personNodeId(graph, person);
    graph.forEachEdge((_edge, attrs, source, target) => {
      if (source !== id && target !== id) return;
      const otherId = source === id ? target : source;
      const other = graph.getNodeAttribute(otherId, 'label') || otherId;
      const confidence = typeof attrs.confidence === 'number' ? ` ${Math.round(attrs.confidence * 100)}%` : '';
      items.push({
        id: `link:${source}:${target}:${attrs.type || ''}`,
        kind: 'link',
        heading: `${attrs.type || 'linked'}${attrs.source ? ` · ${attrs.source}` : ''}${confidence}`,
        body: attrs.evidence ? `${other}. ${attrs.evidence}` : other,
        docId: attrs.evidenceDocIds?.[0],
      });
    });
    if (id) {
      const attrs = graph.getNodeAttributes(id);
      for (const alias of attrs.aliases || []) {
        items.push({
          id: `alias:${normalizeEntityKey(alias)}`,
          kind: 'alias',
          heading: attrs.aliasSource ? `Alias · ${attrs.aliasSource}` : 'Alias',
          body: alias,
        });
      }
    }
    const undo = graph.getAttribute('mergeUndo');
    const key = normalizeEntityKey(person);
    if (Array.isArray(undo)) {
      for (const entry of undo) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as { alias?: string; canonical?: string; source?: string; confidence?: number };
        if (!record.alias || !record.canonical) continue;
        if (normalizeEntityKey(record.alias) !== key && normalizeEntityKey(record.canonical) !== key) continue;
        items.push({
          id: `merge:${normalizeEntityKey(record.alias)}`,
          kind: 'alias',
          heading: `Merge · ${record.source || 'rule'}${typeof record.confidence === 'number' ? ` ${Math.round(record.confidence * 100)}%` : ''}`,
          body: `${record.alias} → ${record.canonical}`,
        });
      }
    }
  }

  for (const relation of relationships) {
    items.push({
      id: `wiki-link:${relation.id}`,
      kind: 'link',
      heading: relation.type,
      body: relation.notes ? `${relation.targetName}. ${relation.notes}` : relation.targetName,
    });
  }

  for (const tag of readTitleTags(serialized, person)) {
    items.push({
      id: `title:${tag.title.toLowerCase()}`,
      kind: 'title',
      heading: `${tag.title} · ${tag.source} ${Math.round(tag.confidence * 100)}%`,
      body: tag.evidence || 'Assigned on this profile',
      docId: tag.docId,
    });
  }

  return items;
}

export function readReviewMarks(serialized: SerializedGraphState | null, person: string): Record<string, ReviewStatus> {
  const graph = deserializeGraph(serialized);
  if (!graph) return {};
  const id = personNodeId(graph, person);
  if (!id) return {};
  return { ...(graph.getNodeAttribute(id, 'reviewMarks') || {}) };
}

export function setReviewMark(
  serialized: SerializedGraphState | null,
  person: string,
  itemId: string,
  status: ReviewStatus | null
): SerializedGraphState {
  const graph = deserializeGraph(serialized) ?? createGraph();
  let id = personNodeId(graph, person);
  if (!id) {
    id = normalizeEntityKey(person).replace(/\s+/g, '_').slice(0, 120);
    if (!graph.hasNode(id)) graph.addNode(id, { label: person.trim(), type: 'Person' });
  }
  const marks = { ...(graph.getNodeAttribute(id, 'reviewMarks') || {}) };
  if (status) marks[itemId] = status;
  else delete marks[itemId];
  graph.setNodeAttribute(id, 'reviewMarks', marks);
  return serializeGraph(graph);
}

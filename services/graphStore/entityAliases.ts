import type { GraphEdgeAttributes, GraphInstance, GraphNodeAttributes, SerializedGraphState } from '../GraphService';
import { createGraph, deserializeGraph, serializeGraph } from '../GraphService';

export type AliasMap = Record<string, string>;

/** "Vargas, Elena" becomes "Elena Vargas". Organizations with a comma are left alone. This is a suggestion, not a merge. */
export function flipCommaPerson(name: string): string | null {
  if (/foundation|inc\b|corp|llc|university|department|agency|committee/i.test(name)) return null;
  const match = name.trim().match(/^([A-Za-z][A-Za-z'-]{1,40}),\s+([A-Za-z][A-Za-z'-]{1,40}(?:\s+[A-Za-z][A-Za-z'-]{1,40})?)$/);
  if (!match) return null;
  return `${match[2]} ${match[1]}`;
}

/** Case and spacing only. Periods and commas stay, so "J. Smith" is not "J Smith". */
export function normalizeEntityKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export type MergeSuggestion = {
  alias: string;
  canonical: string;
  source: 'rule';
  reason: string;
};

/** Comma-reversed names that look like the same person. Nothing is written to the graph. */
export function suggestCommaMerges(labels: string[]): MergeSuggestion[] {
  const byKey = new Map<string, string>();
  for (const label of labels) {
    const key = normalizeEntityKey(label);
    if (!byKey.has(key)) byKey.set(key, label);
  }
  const suggestions: MergeSuggestion[] = [];
  const seen = new Set<string>();
  for (const label of labels) {
    const flipped = flipCommaPerson(label);
    if (!flipped) continue;
    const canonical = byKey.get(normalizeEntityKey(flipped));
    if (!canonical || normalizeEntityKey(canonical) === normalizeEntityKey(label)) continue;
    const id = `${normalizeEntityKey(label)}=>${normalizeEntityKey(canonical)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    suggestions.push({
      alias: label,
      canonical,
      source: 'rule',
      reason: 'The name is the other name with the comma reversed. Applied automatically. Undo if they are different people.',
    });
  }
  return suggestions;
}

function readAliasMap(graph: GraphInstance): AliasMap {
  const raw = graph.getAttribute('aliases');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const map: AliasMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string' && value.trim()) map[key] = value.trim();
  }
  return map;
}

function groupKey(label: string, aliases: AliasMap): string {
  const key = normalizeEntityKey(label);
  const canonical = aliases[key];
  return canonical ? normalizeEntityKey(canonical) : key;
}

function addOrMergeEdge(
  graph: GraphInstance,
  source: string,
  target: string,
  attrs: { type?: string; evidence?: string; evidenceDocIds?: string[] }
): void {
  if (source === target || !graph.hasNode(source) || !graph.hasNode(target)) return;
  if (graph.hasDirectedEdge(source, target)) {
    const existing = graph.getEdgeAttributes(source, target);
    const docIds = new Set([...(existing.evidenceDocIds || []), ...(attrs.evidenceDocIds || [])]);
    graph.setEdgeAttribute(source, target, 'evidenceDocIds', [...docIds]);
    if (!existing.evidence && attrs.evidence) graph.setEdgeAttribute(source, target, 'evidence', attrs.evidence);
    return;
  }
  graph.addDirectedEdge(source, target, {
    type: attrs.type || 'related',
    evidence: attrs.evidence,
    evidenceDocIds: [...(attrs.evidenceDocIds || [])],
  });
}

function mergeNodeInto(graph: GraphInstance, from: string, into: string): void {
  if (from === into || !graph.hasNode(from) || !graph.hasNode(into)) return;
  const fromAttrs = graph.getNodeAttributes(from);
  const intoAttrs = graph.getNodeAttributes(into);
  const docIds = new Set([...(intoAttrs.evidenceDocIds || []), ...(fromAttrs.evidenceDocIds || [])]);
  graph.setNodeAttribute(into, 'evidenceDocIds', [...docIds]);
  const aliases = new Set([...(intoAttrs.aliases || []), fromAttrs.label, ...(fromAttrs.aliases || [])]);
  aliases.delete(intoAttrs.label);
  graph.setNodeAttribute(into, 'aliases', [...aliases].filter((alias) => alias && alias.trim()));

  const outbound = graph.outNeighbors(from).map((target) => ({
    target,
    attrs: { ...graph.getEdgeAttributes(from, target) },
  }));
  const inbound = graph.inNeighbors(from).map((source) => ({
    source,
    attrs: { ...graph.getEdgeAttributes(source, from) },
  }));
  graph.dropNode(from);
  for (const edge of outbound) addOrMergeEdge(graph, into, edge.target, edge.attrs);
  for (const edge of inbound) addOrMergeEdge(graph, edge.source, into, edge.attrs);
}

/** Collapse comma-reversed people and any aliases stored on the graph. */
export function collapseAliasNodes(graph: GraphInstance): void {
  const aliases = readAliasMap(graph);
  const groups = new Map<string, string[]>();
  graph.forEachNode((id, attrs) => {
    const key = groupKey(attrs.label || id, aliases);
    const list = groups.get(key) || [];
    list.push(id);
    groups.set(key, list);
  });

  for (const [key, ids] of groups) {
    const rank = (id: string) => {
      const label = graph.getNodeAttribute(id, 'label') || '';
      return (label.includes(',') ? 0 : 100) + label.length;
    };
    const survivor = ids.slice().sort((a, b) => rank(b) - rank(a))[0];
    const preferred = Object.values(aliases).find((label) => normalizeEntityKey(label) === key);
    if (preferred && graph.getNodeAttribute(survivor, 'label') !== preferred) {
      const previous = graph.getNodeAttribute(survivor, 'label');
      graph.setNodeAttribute(survivor, 'label', preferred);
      if (previous && previous !== preferred) {
        const current = new Set(graph.getNodeAttribute(survivor, 'aliases') || []);
        current.add(previous);
        graph.setNodeAttribute(survivor, 'aliases', [...current]);
      }
    }
    for (const id of ids) {
      if (id !== survivor) mergeNodeInto(graph, id, survivor);
    }
  }
}

type MergeUndo = {
  alias: string;
  canonical: string;
  source: 'user' | 'rule' | 'model';
  confidence: number;
  survivorEvidence: string[];
  survivorAliases: string[];
  aliasNodeId: string;
  aliasAttributes: GraphNodeAttributes;
  edges: Array<{ source: string; target: string; attributes: GraphEdgeAttributes }>;
};

function readUndoLog(graph: GraphInstance): MergeUndo[] {
  const raw = graph.getAttribute('mergeUndo');
  return Array.isArray(raw) ? raw as MergeUndo[] : [];
}

function findNodeByLabel(graph: GraphInstance, label: string): string | undefined {
  const key = normalizeEntityKey(label);
  let found: string | undefined;
  graph.forEachNode((id, attrs) => {
    if (!found && normalizeEntityKey(attrs.label || '') === key) found = id;
  });
  return found;
}

function readRejected(graph: GraphInstance): string[] {
  const raw = graph.getAttribute('rejectedMerges');
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
}

function mergePair(
  graph: GraphInstance,
  aliasName: string,
  canonicalName: string,
  source: 'user' | 'rule' | 'model',
  confidence: number
): void {
  if (!aliasName || !canonicalName || normalizeEntityKey(aliasName) === normalizeEntityKey(canonicalName)) return;
  const aliasId = findNodeByLabel(graph, aliasName);
  const canonicalId = findNodeByLabel(graph, canonicalName);
  const undo: MergeUndo | null = aliasId && canonicalId && aliasId !== canonicalId
    ? {
        alias: aliasName,
        canonical: canonicalName,
        source,
        confidence,
        survivorEvidence: [...(graph.getNodeAttribute(canonicalId, 'evidenceDocIds') || [])],
        survivorAliases: [...(graph.getNodeAttribute(canonicalId, 'aliases') || [])],
        aliasNodeId: aliasId,
        aliasAttributes: { ...graph.getNodeAttributes(aliasId) },
        edges: [
          ...graph.outEdges(aliasId).map((edge) => ({
            source: graph.source(edge),
            target: graph.target(edge),
            attributes: { ...graph.getEdgeAttributes(edge) },
          })),
          ...graph.inEdges(aliasId).map((edge) => ({
            source: graph.source(edge),
            target: graph.target(edge),
            attributes: { ...graph.getEdgeAttributes(edge) },
          })),
        ],
      }
    : null;
  const aliases = readAliasMap(graph);
  aliases[normalizeEntityKey(aliasName)] = canonicalName;
  graph.setAttribute('aliases', aliases);
  if (undo) graph.setAttribute('mergeUndo', [...readUndoLog(graph), undo]);
  collapseAliasNodes(graph);
  const survivor = findNodeByLabel(graph, canonicalName);
  if (survivor) {
    graph.setNodeAttribute(survivor, 'aliasSource', source);
    graph.setNodeAttribute(survivor, 'aliasConfidence', confidence);
  }
}

/** Remember that `alias` is the same entity as `canonical`, then collapse the graph. */
export function recordEntityAlias(
  serialized: SerializedGraphState | null,
  alias: string,
  canonical: string
): SerializedGraphState {
  const graph = deserializeGraph(serialized) ?? createGraph();
  mergePair(graph, alias.trim(), canonical.trim(), 'user', 1);
  return serializeGraph(graph);
}

/**
 * Apply high-confidence comma reversals. Dissimilar names are not merged.
 * Each merge can be undone, and an undone pair is not applied again.
 */
export function applyAutomaticMerges(graph: GraphInstance): void {
  const rejected = new Set(readRejected(graph));
  const labels = graph.nodes().map((id) => graph.getNodeAttribute(id, 'label') || id);
  for (const suggestion of suggestCommaMerges(labels)) {
    const key = `${normalizeEntityKey(suggestion.alias)}=>${normalizeEntityKey(suggestion.canonical)}`;
    if (rejected.has(key)) continue;
    if (!findNodeByLabel(graph, suggestion.alias) || !findNodeByLabel(graph, suggestion.canonical)) continue;
    mergePair(graph, suggestion.alias, suggestion.canonical, 'rule', 0.72);
  }
}

/** Put a user-confirmed merge back the way it was. Later edits to other nodes stay. */
export function undoEntityAlias(serialized: SerializedGraphState | null, alias: string): SerializedGraphState {
  const graph = deserializeGraph(serialized) ?? createGraph();
  const log = readUndoLog(graph);
  const index = [...log].reverse().findIndex((entry) => normalizeEntityKey(entry.alias) === normalizeEntityKey(alias));
  if (index < 0) return serializeGraph(graph);
  const undo = log[log.length - 1 - index];
  const aliases = readAliasMap(graph);
  delete aliases[normalizeEntityKey(undo.alias)];
  graph.setAttribute('aliases', aliases);
  const survivor = findNodeByLabel(graph, undo.canonical);
  if (survivor) {
    graph.setNodeAttribute(survivor, 'evidenceDocIds', undo.survivorEvidence);
    graph.setNodeAttribute(survivor, 'aliases', undo.survivorAliases);
    graph.removeNodeAttribute(survivor, 'aliasSource');
    graph.removeNodeAttribute(survivor, 'aliasConfidence');
  }
  if (!graph.hasNode(undo.aliasNodeId)) {
    graph.addNode(undo.aliasNodeId, undo.aliasAttributes);
  }
  for (const edge of undo.edges) {
    if (!graph.hasNode(edge.source) || !graph.hasNode(edge.target)) continue;
    if (!graph.hasDirectedEdge(edge.source, edge.target)) {
      graph.addDirectedEdge(edge.source, edge.target, edge.attributes);
    }
  }
  graph.setAttribute('mergeUndo', log.filter((entry) => entry !== undo));
  const rejectedKey = `${normalizeEntityKey(undo.alias)}=>${normalizeEntityKey(undo.canonical)}`;
  graph.setAttribute('rejectedMerges', [...readRejected(graph), rejectedKey]);
  return serializeGraph(graph);
}

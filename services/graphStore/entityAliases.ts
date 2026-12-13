import type { GraphInstance, SerializedGraphState } from '../GraphService';
import { createGraph, deserializeGraph, serializeGraph } from '../GraphService';

export type AliasMap = Record<string, string>;

/** "Vargas, Elena" becomes "Elena Vargas". Organizations with a comma are left alone. */
export function flipCommaPerson(name: string): string | null {
  if (/foundation|inc\b|corp|llc|university|department|agency|committee/i.test(name)) return null;
  const match = name.trim().match(/^([A-Za-z][A-Za-z'-]{1,40}),\s+([A-Za-z][A-Za-z'-]{1,40}(?:\s+[A-Za-z][A-Za-z'-]{1,40})?)$/);
  if (!match) return null;
  return `${match[2]} ${match[1]}`;
}

export function normalizeEntityKey(name: string): string {
  const flipped = flipCommaPerson(name) || name;
  return flipped.trim().toLowerCase().replace(/[.'"]/g, '').replace(/\s+/g, ' ');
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

/** Remember that `alias` is the same entity as `canonical`, then collapse the graph. */
export function recordEntityAlias(
  serialized: SerializedGraphState | null,
  alias: string,
  canonical: string
): SerializedGraphState {
  const graph = deserializeGraph(serialized) ?? createGraph();
  const aliases = readAliasMap(graph);
  const aliasName = alias.trim();
  const canonicalName = canonical.trim();
  if (aliasName && canonicalName && normalizeEntityKey(aliasName) !== normalizeEntityKey(canonicalName)) {
    aliases[normalizeEntityKey(aliasName)] = canonicalName;
    graph.setAttribute('aliases', aliases);
  }
  collapseAliasNodes(graph);
  return serializeGraph(graph);
}

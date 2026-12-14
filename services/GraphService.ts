/**
 * Knowledge graph: Graphology-based structure for entities and relations.
 * Nodes = people/orgs from entities + manualSignals + wikis; edges = relations from AI or manual.
 * Serializes to JSON for VaultService.saveProjectState("graph").
 */

import { DirectedGraph } from 'graphology';
import { applyAutomaticMerges, collapseAliasNodes } from './graphStore/entityAliases';
import { cooccurrenceSpan } from './graphStore/cooccurrence';
import { applyAutomaticTitleTags } from './graphStore/titleTags';
import type { DocumentData, ManualSignal, ForensicWiki } from '../types';

export type GraphNodeAttributes = {
  label: string;
  type: string; // Person | Org | Gov | Other | Wiki
  color?: string;
  stance?: string; // Opposition | Friend | Pro | Neutral
  evidenceDocIds?: string[];
  /** Other labels collapsed into this node. */
  aliases?: string[];
  /** Who decided that those aliases are the same entity. */
  aliasSource?: 'user' | 'rule' | 'model';
  /** 1 is a person confirming it. A rule-based comma reversal is lower. */
  aliasConfidence?: number;
  titleTags?: Array<{
    title: string;
    source: 'user' | 'rule';
    confidence: number;
    docId?: string;
    date?: string;
    evidence?: string;
  }>;
  /** Second-level review marks, keyed by the stable item id. */
  reviewMarks?: Record<string, 'reviewed' | 'flagged'>;
};

export type GraphEdgeAttributes = {
  type: string; // e.g. "appointed", "threatened", "reported"
  evidence?: string;
  evidenceDocIds?: string[];
  stance?: string;
  /** rule = co-occurrence in the text. model = Ollama. user = drawn by hand. */
  source?: 'rule' | 'model' | 'user';
  confidence?: number;
};

export type GraphInstance = DirectedGraph<GraphNodeAttributes, GraphEdgeAttributes>;

export type SerializedGraphState = ReturnType<GraphInstance['export']>;

const NODE_COLORS: Record<string, string> = {
  Person: '#3b82f6',
  Org: '#22c55e',
  Gov: '#8b5cf6',
  Other: '#94a3b8',
  Wiki: '#f59e0b',
};

const STANCE_COLORS: Record<string, string> = {
  Opposition: '#ef4444',
  Friend: '#22c55e',
  Pro: '#3b82f6',
  Neutral: '#94a3b8',
};

function nodeId(name: string): string {
  return (name || '').trim().toLowerCase().replace(/\s+/g, '_').slice(0, 120) || `n_${Date.now()}`;
}

function nodeColor(attrs: GraphNodeAttributes): string {
  if (attrs.stance && STANCE_COLORS[attrs.stance]) return STANCE_COLORS[attrs.stance];
  return attrs.color || NODE_COLORS[attrs.type] || NODE_COLORS.Other;
}

/** Create an empty directed graph. */
export function createGraph(): GraphInstance {
  return new DirectedGraph<GraphNodeAttributes, GraphEdgeAttributes>();
}

/** Deserialize from JSON (e.g. from VaultService.getProjectState("graph")). */
export function deserializeGraph(data: unknown): GraphInstance | null {
  if (!data || typeof data !== 'object') return null;
  try {
    const graph = DirectedGraph.from(data as SerializedGraphState);
    return graph as GraphInstance;
  } catch {
    return null;
  }
}

/** Serialize to JSON for persistence. */
export function serializeGraph(graph: GraphInstance): SerializedGraphState {
  return graph.export();
}

/**
 * Add a user-drawn directed edge on the knowledge graph (Evidence Board).
 * Returns updated serialized state, or the same reference if nothing changed.
 */
export function addManualDirectedEdge(
  existingSerialized: SerializedGraphState | null,
  sourceId: string,
  targetId: string,
  edgeType = 'manual'
): SerializedGraphState | null {
  const src = (sourceId || '').trim();
  const tgt = (targetId || '').trim();
  if (!src || !tgt || src === tgt) return existingSerialized;
  const g = deserializeGraph(existingSerialized) ?? createGraph();
  if (!g.hasNode(src) || !g.hasNode(tgt)) return existingSerialized;
  if (g.hasDirectedEdge(src, tgt)) return existingSerialized;
  const t = (edgeType || 'manual').trim().slice(0, 80) || 'manual';
  g.addDirectedEdge(src, tgt, { type: t });
  return serializeGraph(g);
}

/** Add or merge nodes from documents (entities + manualSignals) and wikis. Dedupe by id. */
export function addFromNer(
  graph: GraphInstance,
  documents: DocumentData[],
  wikis: ForensicWiki[]
): void {
  const seen = new Set<string>();

  documents.forEach(doc => {
    (doc.entities || []).forEach(e => {
      const id = nodeId(e.name);
      if (!id || id.length < 2) return;
      if (seen.has(id)) {
        if (graph.hasNode(id)) {
          const attrs = graph.getNodeAttributes(id);
          const docIds = new Set(attrs.evidenceDocIds || []);
          docIds.add(doc.id);
          graph.setNodeAttribute(id, 'evidenceDocIds', Array.from(docIds));
        }
        return;
      }
      seen.add(id);
      if (!graph.hasNode(id)) {
        graph.addNode(id, {
          label: e.name.trim(),
          type: e.type || 'Other',
          color: NODE_COLORS[e.type] || NODE_COLORS.Other,
          evidenceDocIds: [doc.id],
        });
      } else {
        const attrs = graph.getNodeAttributes(id);
        const docIds = new Set(attrs.evidenceDocIds || []);
        docIds.add(doc.id);
        graph.setNodeAttribute(id, 'evidenceDocIds', Array.from(docIds));
      }
    });

    (doc.manualSignals || []).forEach((sig: ManualSignal) => {
      const name = (sig.value || '').trim();
      if (!name || name.length < 2) return;
      const id = nodeId(name);
      if (seen.has(id)) return;
      seen.add(id);
      const type = sig.category === 'Person' ? 'Person' : sig.category === 'Entity' ? 'Org' : 'Other';
      if (!graph.hasNode(id)) {
        graph.addNode(id, {
          label: name,
          type,
          color: NODE_COLORS[type],
          stance: sig.politicalBias === 'None' ? undefined : sig.politicalBias,
          evidenceDocIds: [doc.id],
        });
      } else {
        const attrs = graph.getNodeAttributes(id);
        const docIds = new Set(attrs.evidenceDocIds || []);
        docIds.add(doc.id);
        graph.setNodeAttribute(id, 'evidenceDocIds', Array.from(docIds));
      }
    });
  });

  (wikis || []).forEach(wiki => {
    const name = (wiki.name || '').trim();
    if (!name || name.length < 2) return;
    const id = nodeId(name);
    if (seen.has(id)) return;
    seen.add(id);
    if (!graph.hasNode(id)) {
      graph.addNode(id, {
        label: name,
        type: 'Wiki',
        color: NODE_COLORS.Wiki,
        stance: wiki.politicalLean && wiki.politicalLean !== 'None' ? wiki.politicalLean : undefined,
        evidenceDocIds: wiki.supportingDocIds || [],
      });
    }
  });
}

/** Add directed edges from AI-extracted relations. Dedupe by source+target+type. */
export function addFromAiRelations(
  graph: GraphInstance,
  relations: Array<{ source: string; target: string; type: string; evidence?: string }>,
  evidenceDocId?: string
): void {
  const edgeKey = (a: string, b: string, t: string) => `${nodeId(a)}::${nodeId(b)}::${t}`;
  const seen = new Set<string>();

  relations.forEach(rel => {
    const src = (rel.source || '').trim();
    const tgt = (rel.target || '').trim();
    if (!src || !tgt) return;
    const srcId = nodeId(src);
    const tgtId = nodeId(tgt);
    if (srcId === tgtId) return;
    const key = edgeKey(src, tgt, rel.type || 'related');
    if (seen.has(key)) return;
    seen.add(key);

    if (!graph.hasNode(srcId)) graph.addNode(srcId, { label: src, type: 'Other', color: NODE_COLORS.Other });
    if (!graph.hasNode(tgtId)) graph.addNode(tgtId, { label: tgt, type: 'Other', color: NODE_COLORS.Other });

    const nextType = rel.type || 'related';
    const nextEvidence = rel.evidence?.slice(0, 300);
    if (!graph.hasDirectedEdge(srcId, tgtId)) {
      graph.addDirectedEdge(srcId, tgtId, {
        type: nextType,
        evidence: nextEvidence,
        evidenceDocIds: evidenceDocId ? [evidenceDocId] : [],
        source: 'model',
        confidence: 0.55,
      });
    } else if (nextType !== 'mentioned with') {
      const edge = graph.edge(srcId, tgtId);
      if (edge && graph.getEdgeAttribute(edge, 'type') === 'mentioned with') {
        graph.setEdgeAttribute(edge, 'type', nextType);
        if (nextEvidence) graph.setEdgeAttribute(edge, 'evidence', nextEvidence);
        if (evidenceDocId) graph.setEdgeAttribute(edge, 'evidenceDocIds', [evidenceDocId]);
      }
    }
  });
}

/** Convert graphology graph to { nodes, links } for react-force-graph. */
export function getGraphData(graph: GraphInstance | null): { nodes: Array<{ id: string; [k: string]: unknown }>; links: Array<{ source: string; target: string; [k: string]: unknown }> } {
  if (!graph || graph.order === 0) {
    return { nodes: [], links: [] };
  }
  const nodes = graph.mapNodes((id, attrs) => ({
    id,
    label: attrs.label || id,
    type: attrs.type,
    color: nodeColor(attrs),
    stance: attrs.stance,
    evidenceDocIds: attrs.evidenceDocIds,
  }));
  const links = graph.mapEdges((_, attrs, source, target) => ({
    source,
    target,
    type: attrs.type,
    evidence: attrs.evidence,
    stance: attrs.stance,
  }));
  return { nodes, links };
}

/** Build graph from current documents + wikis, optionally merging into existing graph. */
/** Link entities that appear in the same document. This stays on the machine. */
export function linkCooccurringEntities(graph: GraphInstance, documents: DocumentData[]): void {
  documents.forEach((doc) => {
    const names = [...new Set((doc.entities || []).map((entity) => (entity.name || '').trim()).filter((name) => name.length >= 2))];
    const text = doc.textContent || '';
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const span = cooccurrenceSpan(text, names[i], names[j]);
        if (!span) continue;
        const src = nodeId(names[i]);
        const tgt = nodeId(names[j]);
        if (!graph.hasNode(src) || !graph.hasNode(tgt) || graph.hasDirectedEdge(src, tgt)) continue;
        graph.addDirectedEdge(src, tgt, {
          type: 'mentioned with',
          evidence: span.evidence,
          evidenceDocIds: [doc.id],
          source: 'rule',
          confidence: 0.6,
        });
      }
    }
  });
}

export function buildGraph(
  documents: DocumentData[],
  wikis: ForensicWiki[],
  existingSerialized: SerializedGraphState | null
): SerializedGraphState {
  const graph = existingSerialized ? deserializeGraph(existingSerialized) : null;
  const g = graph || createGraph();
  addFromNer(g, documents, wikis);
  linkCooccurringEntities(g, documents);
  applyAutomaticMerges(g);
  collapseAliasNodes(g);
  applyAutomaticTitleTags(g, documents.map((doc) => ({ id: doc.id, date: doc.date, text: doc.textContent || '' })));
  return serializeGraph(g);
}

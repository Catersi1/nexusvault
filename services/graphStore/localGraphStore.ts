import { DirectedGraph } from 'graphology';
import type { GraphEdgeAttributes, GraphNodeAttributes, SerializedGraphState } from '../GraphService';
import { createGraph, deserializeGraph, serializeGraph } from '../GraphService';

export type LocalGraphNode = {
  id: string;
  label: string;
  type: string;
  evidenceDocIds: string[];
  aliases: string[];
  aliasSource?: 'user' | 'rule' | 'model';
  aliasConfidence?: number;
};

export type LocalGraphEdge = {
  source: string;
  target: string;
  type: string;
  evidence?: string;
  evidenceDocIds: string[];
  provenance?: 'rule' | 'model' | 'user';
  confidence?: number;
};

export type LocalGraphSnapshot = {
  nodes: LocalGraphNode[];
  edges: LocalGraphEdge[];
};

type Graph = DirectedGraph<GraphNodeAttributes, GraphEdgeAttributes>;

function asGraph(serialized: SerializedGraphState | null | undefined): Graph {
  return deserializeGraph(serialized) ?? createGraph();
}

/** In-memory index over the vault's serialized graph. Nothing here opens a network connection. */
export function createLocalGraphStore(serialized: SerializedGraphState | null = null) {
  let graph = asGraph(serialized);

  function nodes(): LocalGraphNode[] {
    return graph.mapNodes((id, attrs) => ({
      id,
      label: attrs.label || id,
      type: attrs.type || 'Other',
      evidenceDocIds: [...(attrs.evidenceDocIds || [])],
      aliases: [...(attrs.aliases || [])],
      aliasSource: attrs.aliasSource,
      aliasConfidence: attrs.aliasConfidence,
    }));
  }

  function edges(): LocalGraphEdge[] {
    return graph.mapEdges((_edge, attrs, source, target) => ({
      source,
      target,
      type: attrs.type || 'related',
      evidence: attrs.evidence,
      evidenceDocIds: [...(attrs.evidenceDocIds || [])],
      provenance: attrs.source,
      confidence: attrs.confidence,
    }));
  }

  return {
    kind: 'local' as const,
    replace(next: SerializedGraphState | null) {
      graph = asGraph(next);
    },
    serialized(): SerializedGraphState {
      return serializeGraph(graph);
    },
    snapshot(): LocalGraphSnapshot {
      return { nodes: nodes(), edges: edges() };
    },
    search(query: string, limit = 20): LocalGraphNode[] {
      const q = query.trim().toLowerCase();
      if (!q) return nodes().slice(0, limit);
      return nodes().filter((node) => node.label.toLowerCase().includes(q) || node.id.includes(q)).slice(0, limit);
    },
    neighbors(id: string): LocalGraphEdge[] {
      return edges().filter((edge) => edge.source === id || edge.target === id);
    },
    /**
     * Shortest link between two labels, walking edges in either direction.
     * Hop count is capped so a large vault cannot run an unbounded walk.
     */
    shortestPath(from: string, to: string, maxHops = 8): LocalGraphNode[] {
      const hops = Math.min(15, Math.max(1, Math.trunc(maxHops) || 8));
      const starts = this.search(from, 8);
      const goals = new Set(this.search(to, 8).map((node) => node.id));
      if (starts.length === 0 || goals.size === 0) return [];
      const adjacent = new Map<string, string[]>();
      graph.forEachNode((id) => adjacent.set(id, []));
      graph.forEachEdge((_edge, _attrs, source, target) => {
        adjacent.get(source)?.push(target);
        adjacent.get(target)?.push(source);
      });
      for (const start of starts) {
        if (goals.has(start.id)) return [start];
        const previous = new Map<string, string | null>([[start.id, null]]);
        const queue: Array<{ id: string; depth: number }> = [{ id: start.id, depth: 0 }];
        while (queue.length > 0) {
          const current = queue.shift()!;
          if (current.depth >= hops) continue;
          for (const next of adjacent.get(current.id) || []) {
            if (previous.has(next)) continue;
            previous.set(next, current.id);
            if (goals.has(next)) {
              const path: string[] = [];
              let cursor: string | null = next;
              while (cursor) {
                path.push(cursor);
                cursor = previous.get(cursor) ?? null;
              }
              path.reverse();
              const byId = new Map(nodes().map((node) => [node.id, node]));
              return path.map((id) => byId.get(id)!).filter(Boolean);
            }
            queue.push({ id: next, depth: current.depth + 1 });
          }
        }
      }
      return [];
    },
  };
}

export type LocalGraphStore = ReturnType<typeof createLocalGraphStore>;

import type { Neo4jExportNode, Neo4jExportRel, Neo4jVaultExportSnapshot } from '../../services/neo4jBridgeService';

export const KG_STORAGE_KEY_FILE = 'nexus_kg_graph';
export const KG_STORAGE_KEY_NEO4J = 'nexus_kg_neo4j_snapshot';

export type Neo4jTable =
  | 'graph_nodes'
  | 'graph_rels'
  | 'vault_docs'
  | 'vault_rag'
  | 'vault_vectors'
  | 'vault_wikis'
  | 'vault_case'
  | 'vault_signals'
  | 'vault_bits';

export interface KgNode {
  id?: string;
  type?: string;
  name?: string;
  source_file?: string;
  docIds?: string[];
}

export interface KgRelationship {
  source?: string;
  target?: string;
  type?: string;
  source_file?: string;
  evidence?: string;
}

export type KgLibraryCanvasPayload = {
  nodes: Array<{ id: string; name?: string; type?: string }>;
  links: Array<{ source: string; target: string; type?: string; evidence?: string }>;
};

export interface KgGraph {
  nodes: KgNode[];
  relationships: KgRelationship[];
}

export function loadNeo4jFromStorage(): {
  graph: KgGraph | null;
  vault: Neo4jVaultExportSnapshot | null;
} {
  try {
    const raw = localStorage.getItem(KG_STORAGE_KEY_NEO4J);
    if (!raw) return { graph: null, vault: null };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed?.version === 2 && parsed.graph && typeof parsed.graph === 'object') {
      const g = parsed.graph as KgGraph;
      const vault = (parsed.vault as Neo4jVaultExportSnapshot) || null;
      const hasGraph = (g.nodes?.length || 0) > 0 || (g.relationships?.length || 0) > 0;
      const hasVault =
        vault &&
        Object.values(vault).some((arr) => Array.isArray(arr) && (arr as unknown[]).length > 0);
      if (hasGraph || hasVault) return { graph: g, vault };
    }
    if (Array.isArray(parsed?.nodes) || Array.isArray(parsed?.relationships)) {
      return {
        graph: {
          nodes: Array.isArray(parsed.nodes) ? (parsed.nodes as KgNode[]) : [],
          relationships: Array.isArray(parsed.relationships) ? (parsed.relationships as KgRelationship[]) : [],
        },
        vault: null,
      };
    }
  } catch {
    /* ignore */
  }
  return { graph: null, vault: null };
}

/** JSON from kg_extractor: keep the spreadsheet columns, drop anything else on the node. */
export function fileGraphToKg(g: KgGraph): KgGraph {
  return {
    nodes: (g.nodes || []).map((n) => ({
      id: n.id,
      type: n.type,
      name: n.name,
      source_file: n.source_file,
    })),
    relationships: (g.relationships || []).map((r) => ({
      source: r.source,
      target: r.target,
      type: r.type,
      source_file: r.source_file,
    })),
  };
}

export function neo4jExportToKg(nodes: Neo4jExportNode[], rels: Neo4jExportRel[]): KgGraph {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      name: n.name,
      type: n.type,
      docIds: n.docIds,
      source_file: n.docIds?.length ? n.docIds.join(', ') : undefined,
    })),
    relationships: rels.map((r) => ({
      source: r.source,
      target: r.target,
      type: r.type,
      evidence: r.evidence,
    })),
  };
}

/** Graph nodes = canvas GraphNode; vault = Nexus mirror. Open the first tab that actually has rows. */
export function pickNeo4jTableWithData(
  nodes: Neo4jExportNode[] | undefined,
  rels: Neo4jExportRel[] | undefined,
  vault: Neo4jVaultExportSnapshot | null | undefined
): Neo4jTable {
  if (nodes?.length) return 'graph_nodes';
  if (rels?.length) return 'graph_rels';
  const v = vault;
  if (v?.documents?.length) return 'vault_docs';
  if (v?.ragEntries?.length) return 'vault_rag';
  if (v?.vectorChunks?.length) return 'vault_vectors';
  if (v?.wikis?.length) return 'vault_wikis';
  if (v?.caseNotes?.length) return 'vault_case';
  if (v?.manualSignals?.length) return 'vault_signals';
  if (v?.informationBits?.length) return 'vault_bits';
  return 'graph_nodes';
}

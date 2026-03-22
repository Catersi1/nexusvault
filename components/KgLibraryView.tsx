/**
 * Graph library: spreadsheet-style nodes & relationships.
 * Sources: (1) JSON from kg_extractor, (2) live Neo4j via local bridge (npm run neo4j-bridge).
 */

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { Search, FileJson, Trash2, RefreshCw, Database, LayoutGrid, ExternalLink } from 'lucide-react';
import {
  getNeo4jBridgeUrl,
  neo4jBridgeExportAll,
  type Neo4jExportNode,
  type Neo4jExportRel,
  type Neo4jVaultExportSnapshot,
} from '../services/neo4jBridgeService';

const STORAGE_KEY_FILE = 'nexus_kg_graph';
const STORAGE_KEY_NEO4J = 'nexus_kg_neo4j_snapshot';

type Neo4jTable =
  | 'graph_nodes'
  | 'graph_rels'
  | 'vault_docs'
  | 'vault_rag'
  | 'vault_vectors'
  | 'vault_wikis'
  | 'vault_case'
  | 'vault_signals'
  | 'vault_bits';

export type KgLibraryCanvasPayload = {
  nodes: Array<{ id: string; name?: string; type?: string }>;
  links: Array<{ source: string; target: string; type?: string; evidence?: string }>;
};

interface KgNode {
  id?: string;
  type?: string;
  name?: string;
  source_file?: string;
  docIds?: string[];
}

interface KgRelationship {
  source?: string;
  target?: string;
  type?: string;
  source_file?: string;
  evidence?: string;
}

interface KgGraph {
  nodes: KgNode[];
  relationships: KgRelationship[];
}

function loadNeo4jFromStorage(): {
  graph: KgGraph | null;
  vault: Neo4jVaultExportSnapshot | null;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_NEO4J);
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

interface Props {
  isDarkMode: boolean;
  /** Add selected subgraph to the forensic Canvas and switch tab */
  onImportToCanvas?: (payload: KgLibraryCanvasPayload) => void;
  /** Jump to Settings (Neo4j bridge URL / API key) */
  onOpenSettings?: () => void;
}

function fileGraphToKg(g: KgGraph): KgGraph {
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

function neo4jExportToKg(nodes: Neo4jExportNode[], rels: Neo4jExportRel[]): KgGraph {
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

/** Graph nodes = canvas `GraphNode`; vault = Nexus* mirror. Open the first tab that actually has rows. */
function pickNeo4jTableWithData(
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

export default function KgLibraryView({ isDarkMode, onImportToCanvas, onOpenSettings }: Props) {
  const [dataSource, setDataSource] = useState<'file' | 'neo4j'>(() => {
    const n = loadNeo4jFromStorage();
    const hasNeo =
      (n.graph?.nodes?.length || 0) > 0 ||
      (n.graph?.relationships?.length || 0) > 0 ||
      (n.vault &&
        Object.values(n.vault).some((arr) => Array.isArray(arr) && (arr as unknown[]).length > 0));
    if (hasNeo) return 'neo4j';
    try {
      if (localStorage.getItem(STORAGE_KEY_FILE)) return 'file';
    } catch {
      /* ignore */
    }
    return 'file';
  });

  const [fileGraph, setFileGraph] = useState<KgGraph | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_FILE);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as KgGraph;
      if (parsed?.nodes?.length || parsed?.relationships?.length) return fileGraphToKg(parsed);
      return null;
    } catch {
      return null;
    }
  });

  const [neo4jGraph, setNeo4jGraph] = useState<KgGraph | null>(() => loadNeo4jFromStorage().graph);
  const [neo4jVault, setNeo4jVault] = useState<Neo4jVaultExportSnapshot | null>(() => loadNeo4jFromStorage().vault);
  const [neo4jTable, setNeo4jTable] = useState<Neo4jTable>(() => {
    const n = loadNeo4jFromStorage();
    const g = n.graph;
    const v = n.vault;
    if (!g?.nodes?.length && !g?.relationships?.length && !v) return 'graph_nodes';
    return pickNeo4jTableWithData(
      g?.nodes as Neo4jExportNode[] | undefined,
      (g?.relationships || []) as Neo4jExportRel[],
      v
    );
  });

  const [neo4jLoading, setNeo4jLoading] = useState(false);
  const [neo4jError, setNeo4jError] = useState<string | null>(null);
  const [neo4jLimits, setNeo4jLimits] = useState<{ maxNodes: number; maxRels: number } | null>(null);

  const graph = dataSource === 'neo4j' ? neo4jGraph : fileGraph;

  const [nodeSearch, setNodeSearch] = useState('');
  const [relSearch, setRelSearch] = useState('');
  const [vaultSearch, setVaultSearch] = useState('');
  const [activeTable, setActiveTable] = useState<'nodes' | 'relationships'>('nodes');
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(() => new Set());
  const [selectedRelKeys, setSelectedRelKeys] = useState<Set<string>>(() => new Set());
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (fileGraph) return;
    fetch('/kg_graph.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const nodes = Array.isArray(data.nodes) ? data.nodes : [];
        const relationships = Array.isArray(data.relationships) ? data.relationships : [];
        if (!nodes.length && !relationships.length) return;
        const g = fileGraphToKg({ nodes, relationships });
        setFileGraph(g);
        localStorage.setItem(STORAGE_KEY_FILE, JSON.stringify(g));
      })
      .catch(() => {});
  }, [fileGraph]);

  const saveFileToStorage = useCallback((g: KgGraph | null) => {
    if (g) localStorage.setItem(STORAGE_KEY_FILE, JSON.stringify(g));
    else localStorage.removeItem(STORAGE_KEY_FILE);
  }, []);

  const saveNeo4jToStorage = useCallback((g: KgGraph | null, vault: Neo4jVaultExportSnapshot | null) => {
    const hasGraph = g && ((g.nodes?.length || 0) > 0 || (g.relationships?.length || 0) > 0);
    const hasVault =
      vault && Object.values(vault).some((arr) => Array.isArray(arr) && arr.length > 0);
    if (!hasGraph && !hasVault) {
      try {
        localStorage.removeItem(STORAGE_KEY_NEO4J);
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      localStorage.setItem(
        STORAGE_KEY_NEO4J,
        JSON.stringify({
          version: 2,
          graph: g || { nodes: [], relationships: [] },
          vault: vault || undefined,
        })
      );
    } catch {
      /* ignore */
    }
  }, []);

  const handleFileLoad = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = reader.result as string;
          const parsed = JSON.parse(text) as KgGraph;
          const nodes = Array.isArray(parsed?.nodes) ? parsed.nodes : [];
          const relationships = Array.isArray(parsed?.relationships) ? parsed.relationships : [];
          const g = fileGraphToKg({ nodes, relationships });
          setFileGraph(g);
          saveFileToStorage(g);
          setDataSource('file');
          setSelectedNodeIds(new Set());
          setSelectedRelKeys(new Set());
        } catch (err) {
          console.error('Invalid KG JSON:', err);
          alert('Invalid JSON. Use the file exported by kg_extractor (--output_json).');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [saveFileToStorage]
  );

  const clearCurrentSource = useCallback(() => {
    if (dataSource === 'file') {
      setFileGraph(null);
      saveFileToStorage(null);
    } else {
      setNeo4jGraph(null);
      setNeo4jVault(null);
      saveNeo4jToStorage(null, null);
    }
    setNodeSearch('');
    setRelSearch('');
    setVaultSearch('');
    setSelectedNodeIds(new Set());
    setSelectedRelKeys(new Set());
    setNeo4jError(null);
    setNeo4jLimits(null);
  }, [dataSource, saveFileToStorage, saveNeo4jToStorage]);

  const refreshFromNeo4j = useCallback(async () => {
    const base = getNeo4jBridgeUrl().replace(/\/$/, '');
    setNeo4jLoading(true);
    setNeo4jError(null);
    try {
      const res = await neo4jBridgeExportAll(base, {
        maxNodes: 8000,
        maxRels: 25000,
        includeVault: true,
      });
      if (!res.ok) {
        setNeo4jError(res.error || 'Export failed');
        return;
      }
      const g = neo4jExportToKg(res.nodes || [], res.relationships || []);
      setNeo4jGraph(g);
      setNeo4jVault(res.vault ?? null);
      saveNeo4jToStorage(g, res.vault ?? null);
      setNeo4jLimits(res.limits || null);
      setDataSource('neo4j');
      setNeo4jTable(pickNeo4jTableWithData(res.nodes, res.relationships, res.vault ?? null));
      setSelectedNodeIds(new Set());
      setSelectedRelKeys(new Set());
    } finally {
      setNeo4jLoading(false);
    }
  }, [saveNeo4jToStorage]);

  const filteredNodes = useMemo(() => {
    if (!graph?.nodes.length) return [];
    const q = nodeSearch.trim().toLowerCase();
    if (!q) return graph.nodes;
    return graph.nodes.filter((n) => {
      const docStr = (n.docIds || []).join(' ').toLowerCase();
      return (
        (n.name ?? '').toLowerCase().includes(q) ||
        (n.type ?? '').toLowerCase().includes(q) ||
        (n.id ?? '').toLowerCase().includes(q) ||
        (n.source_file ?? '').toLowerCase().includes(q) ||
        docStr.includes(q)
      );
    });
  }, [graph?.nodes, nodeSearch]);

  const filteredRels = useMemo(() => {
    if (!graph?.relationships.length) return [];
    const q = relSearch.trim().toLowerCase();
    if (!q) return graph.relationships;
    return graph.relationships.filter(
      (r) =>
        (r.source ?? '').toLowerCase().includes(q) ||
        (r.target ?? '').toLowerCase().includes(q) ||
        (r.type ?? '').toLowerCase().includes(q) ||
        (r.source_file ?? '').toLowerCase().includes(q) ||
        (r.evidence ?? '').toLowerCase().includes(q)
    );
  }, [graph?.relationships, relSearch]);

  const qv = vaultSearch.trim().toLowerCase();
  const filteredVaultDocs = useMemo(() => {
    const rows = neo4jVault?.documents || [];
    if (!qv) return rows;
    return rows.filter(
      (r) =>
        (r.docId || '').toLowerCase().includes(qv) ||
        (r.title || '').toLowerCase().includes(qv) ||
        (r.status || '').toLowerCase().includes(qv) ||
        (r.excerptPreview || '').toLowerCase().includes(qv)
    );
  }, [neo4jVault?.documents, vaultSearch]);

  const filteredVaultRag = useMemo(() => {
    const rows = neo4jVault?.ragEntries || [];
    if (!qv) return rows;
    return rows.filter(
      (r) =>
        (r.id || '').toLowerCase().includes(qv) ||
        (r.title || '').toLowerCase().includes(qv) ||
        (r.category || '').toLowerCase().includes(qv) ||
        (r.preview || '').toLowerCase().includes(qv)
    );
  }, [neo4jVault?.ragEntries, vaultSearch]);

  const filteredVaultVec = useMemo(() => {
    const rows = neo4jVault?.vectorChunks || [];
    if (!qv) return rows;
    return rows.filter(
      (r) =>
        (r.id || '').toLowerCase().includes(qv) ||
        (r.chunkType || '').toLowerCase().includes(qv) ||
        (r.preview || '').toLowerCase().includes(qv)
    );
  }, [neo4jVault?.vectorChunks, vaultSearch]);

  const filteredVaultWikis = useMemo(() => {
    const rows = neo4jVault?.wikis || [];
    if (!qv) return rows;
    return rows.filter(
      (r) =>
        (r.id || '').toLowerCase().includes(qv) ||
        (r.name || '').toLowerCase().includes(qv) ||
        (r.category || '').toLowerCase().includes(qv) ||
        (r.bioPreview || '').toLowerCase().includes(qv)
    );
  }, [neo4jVault?.wikis, vaultSearch]);

  const filteredVaultCase = useMemo(() => {
    const rows = neo4jVault?.caseNotes || [];
    if (!qv) return rows;
    return rows.filter(
      (r) =>
        (r.id || '').toLowerCase().includes(qv) ||
        (r.kind || '').toLowerCase().includes(qv) ||
        (r.preview || '').toLowerCase().includes(qv)
    );
  }, [neo4jVault?.caseNotes, vaultSearch]);

  const filteredVaultSignals = useMemo(() => {
    const rows = neo4jVault?.manualSignals || [];
    if (!qv) return rows;
    return rows.filter(
      (r) =>
        (r.id || '').toLowerCase().includes(qv) ||
        (r.category || '').toLowerCase().includes(qv) ||
        (r.value || '').toLowerCase().includes(qv)
    );
  }, [neo4jVault?.manualSignals, vaultSearch]);

  const filteredVaultBits = useMemo(() => {
    const rows = neo4jVault?.informationBits || [];
    if (!qv) return rows;
    return rows.filter(
      (r) =>
        (r.id || '').toLowerCase().includes(qv) ||
        (r.bitType || '').toLowerCase().includes(qv) ||
        (r.preview || '').toLowerCase().includes(qv)
    );
  }, [neo4jVault?.informationBits, vaultSearch]);

  const showGraphNodes = dataSource === 'file' ? activeTable === 'nodes' : neo4jTable === 'graph_nodes';
  const showGraphRels = dataSource === 'file' ? activeTable === 'relationships' : neo4jTable === 'graph_rels';

  const relRowKey = (r: KgRelationship, i: number) =>
    `${r.source ?? ''}|${r.type ?? ''}|${r.target ?? ''}|${i}`;

  const toggleNodeSelect = useCallback((id: string) => {
    setSelectedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleRelSelect = useCallback((key: string) => {
    setSelectedRelKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const selectAllFilteredNodes = useCallback(() => {
    const ids = filteredNodes.map((n) => n.id).filter(Boolean) as string[];
    setSelectedNodeIds(new Set(ids));
  }, [filteredNodes]);

  const selectAllFilteredRels = useCallback(() => {
    const keys = filteredRels.map((r, i) => relRowKey(r, i));
    setSelectedRelKeys(new Set(keys));
  }, [filteredRels]);

  const handleOpenOnCanvas = useCallback(() => {
    if (!onImportToCanvas || !graph) return;
    const nodeMode = dataSource === 'file' ? activeTable === 'nodes' : neo4jTable === 'graph_nodes';
    const nodeSet = new Set<string>();
    if (nodeMode) {
      filteredNodes.forEach((n) => {
        const id = n.id;
        if (id && selectedNodeIds.has(id)) nodeSet.add(id);
      });
    } else {
      filteredRels.forEach((r, i) => {
        if (!selectedRelKeys.has(relRowKey(r, i))) return;
        if (r.source) nodeSet.add(r.source);
        if (r.target) nodeSet.add(r.target);
      });
    }
    if (nodeSet.size === 0) {
      alert('Select at least one row (checkbox), or use “Select all filtered”.');
      return;
    }
    const nodes = graph.nodes.filter((n) => n.id && nodeSet.has(n.id));
    const links = graph.relationships.filter(
      (l) => l.source && l.target && nodeSet.has(l.source) && nodeSet.has(l.target)
    );
    onImportToCanvas({
      nodes: nodes.map((n) => ({ id: n.id!, name: n.name, type: n.type })),
      links: links.map((l) => ({
        source: l.source!,
        target: l.target!,
        type: l.type,
        evidence: l.evidence,
      })),
    });
  }, [
    onImportToCanvas,
    graph,
    dataSource,
    activeTable,
    neo4jTable,
    filteredNodes,
    filteredRels,
    selectedNodeIds,
    selectedRelKeys,
  ]);

  const showCanvasImport =
    !!onImportToCanvas &&
    (dataSource === 'file' || neo4jTable === 'graph_nodes' || neo4jTable === 'graph_rels');

  const base = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200';
  const card = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-slate-200';
  const input = isDarkMode
    ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400';
  const tableHead = isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600';
  const tableRow = isDarkMode ? 'hover:bg-slate-800/70' : 'hover:bg-slate-50';

  const showDocCol = dataSource === 'neo4j' || (graph?.nodes || []).some((n) => (n.docIds?.length ?? 0) > 0);
  const showEvidenceCol =
    dataSource === 'neo4j' || (graph?.relationships || []).some((r) => (r.evidence || '').length > 0);

  return (
    <div className={`flex-1 flex flex-col overflow-hidden ${base}`}>
      <div className="flex-shrink-0 flex flex-wrap items-center justify-between gap-4 p-4 border-b border-slate-700/50">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-[10px] font-black uppercase tracking-widest ${isDarkMode ? 'text-slate-500' : 'text-slate-500'}`}>
            Source
          </span>
          <button
            type="button"
            onClick={() => {
              setDataSource('file');
              setNeo4jError(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              dataSource === 'file'
                ? 'bg-indigo-600 text-white'
                : isDarkMode
                  ? 'text-slate-400 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            JSON file
          </button>
          <button
            type="button"
            onClick={() => setDataSource('neo4j')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 ${
              dataSource === 'neo4j'
                ? 'bg-indigo-600 text-white'
                : isDarkMode
                  ? 'text-slate-400 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Database size={14} />
            Neo4j
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dataSource === 'file' && (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${card} text-sm font-medium transition-colors`}
              >
                <FileJson size={16} />
                Load JSON
              </button>
              <button
                type="button"
                onClick={clearCurrentSource}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${card} text-sm font-medium text-rose-500 hover:bg-rose-500/10 transition-colors`}
              >
                <Trash2 size={16} />
                Clear
              </button>
            </>
          )}
          {dataSource === 'neo4j' && (
            <>
              <button
                type="button"
                onClick={() => refreshFromNeo4j()}
                disabled={neo4jLoading}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${card} text-sm font-medium transition-colors disabled:opacity-50`}
              >
                <RefreshCw size={16} className={neo4jLoading ? 'animate-spin' : ''} />
                {neo4jLoading ? 'Loading…' : 'Refresh from Neo4j'}
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${card} text-sm font-medium transition-colors`}
                >
                  <ExternalLink size={16} />
                  Bridge settings
                </button>
              )}
              <button
                type="button"
                onClick={clearCurrentSource}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${card} text-sm font-medium text-rose-500 hover:bg-rose-500/10 transition-colors`}
              >
                <Trash2 size={16} />
                Clear cache
              </button>
            </>
          )}
          {showCanvasImport && (
            <button
              type="button"
              onClick={handleOpenOnCanvas}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-colors"
            >
              <LayoutGrid size={16} />
              Open on Canvas
            </button>
          )}
        </div>
        <span className="text-sm opacity-70 w-full sm:w-auto sm:text-right">
          {(graph?.nodes ?? []).length} nodes · {(graph?.relationships ?? []).length} relationships
          {neo4jLimits &&
            ` (cap ${neo4jLimits.maxNodes} / ${neo4jLimits.maxRels})`}
        </span>
      </div>
        <input ref={fileInputRef} type="file" accept=".json" onChange={handleFileLoad} className="hidden" />

      {dataSource === 'file' && !fileGraph && (
        <div
          className={`flex-shrink-0 mx-4 mt-2 px-4 py-3 rounded-xl border text-sm ${isDarkMode ? 'bg-amber-950/40 border-amber-500/30 text-amber-100' : 'bg-amber-50 border-amber-200 text-amber-950'}`}
        >
          <p className="font-bold mb-1">No JSON graph loaded</p>
          <p className="text-xs opacity-90">
            Switch source to <strong>Neo4j</strong>, start the bridge, then click <strong>Refresh from Neo4j</strong> to load vault + graph data — or use <strong>Load JSON</strong> for a kg_extractor export.
          </p>
        </div>
      )}

      {dataSource === 'neo4j' && (
        <div
          className={`flex-shrink-0 px-4 py-2 text-xs border-b border-slate-700/30 ${isDarkMode ? 'bg-slate-800/40 text-slate-400' : 'bg-slate-100 text-slate-600'}`}
        >
          Bridge: <code className="font-mono">{getNeo4jBridgeUrl()}</code>
          {neo4jError && <span className="ml-3 text-rose-500 font-medium">— {neo4jError}</span>}
          {!neo4jGraph && !neo4jVault && !neo4jLoading && !neo4jError && (
            <span className="ml-3">Click “Refresh from Neo4j” after starting the bridge and syncing data.</span>
          )}
          {neo4jVault &&
            Object.values(neo4jVault).some((arr) => Array.isArray(arr) && arr.length > 0) && (
              <span className="ml-3 block sm:inline">
                Vault tables loaded — use Settings → <strong>Push vault + RAG to Neo4j</strong> to refresh mirrored app data.
              </span>
            )}
        </div>
      )}

      <div className="flex-shrink-0 flex flex-wrap gap-2 p-2 border-b border-slate-700/30">
        {dataSource === 'file' ? (
          <>
            <button
              type="button"
              onClick={() => setActiveTable('nodes')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTable === 'nodes' ? 'bg-indigo-600 text-white' : isDarkMode ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-200'}`}
            >
              Nodes
            </button>
            <button
              type="button"
              onClick={() => setActiveTable('relationships')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTable === 'relationships' ? 'bg-indigo-600 text-white' : isDarkMode ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-200'}`}
            >
              Relationships
            </button>
          </>
        ) : (
          (
            [
              ['graph_nodes', 'Graph nodes'],
              ['graph_rels', 'Graph rels'],
              ['vault_docs', 'Vault docs'],
              ['vault_rag', 'Curated RAG'],
              ['vault_vectors', 'Embedding RAG'],
              ['vault_wikis', 'Wikis'],
              ['vault_case', 'Case notes'],
              ['vault_signals', 'Signals'],
              ['vault_bits', 'Intel bits'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setNeo4jTable(id);
                setVaultSearch('');
              }}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                neo4jTable === id
                  ? 'bg-indigo-600 text-white'
                  : isDarkMode
                    ? 'text-slate-400 hover:bg-slate-800'
                    : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))
        )}
      </div>

      <div className="flex-1 flex flex-col min-h-0 p-4">
        {showGraphNodes && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                placeholder="Search nodes (name, type, id, documents)…"
                value={nodeSearch}
                onChange={(e) => setNodeSearch(e.target.value)}
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
              <button
                type="button"
                onClick={selectAllFilteredNodes}
                className={`text-xs font-bold px-3 py-2 rounded-lg border ${card}`}
              >
                Select all filtered
              </button>
              <button
                type="button"
                onClick={() => setSelectedNodeIds(new Set())}
                className={`text-xs font-bold px-3 py-2 rounded-lg border ${card}`}
              >
                Clear selection
              </button>
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[640px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-2 py-3 w-10 font-semibold">
                      <span className="sr-only">Select</span>
                    </th>
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">ID</th>
                    {showDocCol ? (
                      <th className="px-4 py-3 font-semibold">Documents</th>
                    ) : (
                      <th className="px-4 py-3 font-semibold">Source file</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filteredNodes.map((n, i) => {
                    const id = n.id || `row-${i}`;
                    const checked = !!(n.id && selectedNodeIds.has(n.id));
                    return (
                      <tr key={`${id}-${i}`} className={`border-t border-slate-700/30 ${tableRow}`}>
                        <td className="px-2 py-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-500"
                            checked={checked}
                            disabled={!n.id}
                            onChange={() => n.id && toggleNodeSelect(n.id)}
                            aria-label={`Select ${n.name || id}`}
                          />
                        </td>
                        <td className="px-4 py-2 font-medium">{n.name ?? '—'}</td>
                        <td className="px-4 py-2">{n.type ?? '—'}</td>
                        <td className="px-4 py-2 opacity-70 font-mono text-xs break-all max-w-[180px]">{n.id ?? '—'}</td>
                        <td className="px-4 py-2 opacity-70 text-xs break-all max-w-[280px]">
                          {showDocCol
                            ? (n.docIds?.length ? n.docIds.join(', ') : n.source_file ?? '—')
                            : n.source_file ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!filteredNodes.length && (
                <div className="p-8 text-center opacity-60 space-y-2 max-w-xl mx-auto">
                  {dataSource === 'neo4j' && !neo4jGraph && !neo4jVault ? (
                    <p>No Neo4j snapshot yet — click <strong>Refresh from Neo4j</strong> (bridge must be running).</p>
                  ) : dataSource === 'neo4j' &&
                    neo4jGraph &&
                    (neo4jGraph.nodes?.length ?? 0) === 0 &&
                    neo4jVault &&
                    Object.values(neo4jVault).some((a) => Array.isArray(a) && a.length > 0) ? (
                    <>
                      <p>
                        <strong>Graph nodes</strong> are empty — Neo4j only has <strong>Nexus vault</strong> data (documents, signals, etc.), not forensic-canvas <code className="text-xs bg-slate-500/20 px-1 rounded">GraphNode</code> rows.
                      </p>
                      <p className="text-sm">
                        Open the <strong>Vault docs</strong>, <strong>Signals</strong>, or <strong>Embedding RAG</strong> tab above to browse mirrored data.
                      </p>
                    </>
                  ) : (
                    <p>No nodes match the search (or no data loaded).</p>
                  )}
                </div>
              )}
            </div>
          </>
        )}
        {showGraphRels && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                placeholder="Search relationships (source, target, type, evidence)…"
                value={relSearch}
                onChange={(e) => setRelSearch(e.target.value)}
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
              <button
                type="button"
                onClick={selectAllFilteredRels}
                className={`text-xs font-bold px-3 py-2 rounded-lg border ${card}`}
              >
                Select all filtered
              </button>
              <button
                type="button"
                onClick={() => setSelectedRelKeys(new Set())}
                className={`text-xs font-bold px-3 py-2 rounded-lg border ${card}`}
              >
                Clear selection
              </button>
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[720px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-2 py-3 w-10 font-semibold">
                      <span className="sr-only">Select</span>
                    </th>
                    <th className="px-4 py-3 font-semibold">Source</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Target</th>
                    {showEvidenceCol ? (
                      <th className="px-4 py-3 font-semibold">Evidence</th>
                    ) : (
                      <th className="px-4 py-3 font-semibold">Source file</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filteredRels.map((r, i) => {
                    const key = relRowKey(r, i);
                    return (
                      <tr key={key} className={`border-t border-slate-700/30 ${tableRow}`}>
                        <td className="px-2 py-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-500"
                            checked={selectedRelKeys.has(key)}
                            onChange={() => toggleRelSelect(key)}
                            aria-label={`Select relationship ${r.source} → ${r.target}`}
                          />
                        </td>
                        <td className="px-4 py-2 font-medium font-mono text-xs break-all max-w-[160px]">{r.source ?? '—'}</td>
                        <td className="px-4 py-2">{r.type ?? '—'}</td>
                        <td className="px-4 py-2 font-medium font-mono text-xs break-all max-w-[160px]">{r.target ?? '—'}</td>
                        <td className="px-4 py-2 opacity-70 text-xs break-all max-w-[280px]">
                          {showEvidenceCol ? r.evidence || '—' : r.source_file ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!filteredRels.length && (
                <div className="p-8 text-center opacity-60">
                  {dataSource === 'neo4j' && !neo4jGraph
                    ? 'No Neo4j snapshot yet — use Refresh from Neo4j.'
                    : 'No relationships match the search (or no data loaded).'}
                </div>
              )}
            </div>
          </>
        )}

        {dataSource === 'neo4j' && neo4jTable === 'vault_docs' && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                value={vaultSearch}
                onChange={(e) => setVaultSearch(e.target.value)}
                placeholder="Search documents (id, title, status, excerpt)…"
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[640px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Doc ID</th>
                    <th className="px-4 py-3 font-semibold">Title</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Excerpt</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVaultDocs.map((r) => (
                    <tr key={r.docId} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-mono text-xs break-all max-w-[140px]">{r.docId}</td>
                      <td className="px-4 py-2 font-medium">{r.title ?? '—'}</td>
                      <td className="px-4 py-2 text-xs opacity-80">{r.date ?? '—'}</td>
                      <td className="px-4 py-2 text-xs">{r.status ?? '—'}</td>
                      <td className="px-4 py-2 text-xs opacity-80 max-w-md">{r.excerptPreview || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredVaultDocs.length && (
                <div className="p-8 text-center opacity-60">
                  {(neo4jVault?.documents?.length ?? 0) === 0
                    ? 'No vault documents in Neo4j yet — run Push vault + RAG to Neo4j in Settings, then refresh.'
                    : 'No rows match the search.'}
                </div>
              )}
            </div>
          </>
        )}

        {dataSource === 'neo4j' && neo4jTable === 'vault_rag' && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                value={vaultSearch}
                onChange={(e) => setVaultSearch(e.target.value)}
                placeholder="Search curated RAG entries…"
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[560px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">ID</th>
                    <th className="px-4 py-3 font-semibold">Title</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Preview</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVaultRag.map((r) => (
                    <tr key={r.id} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-mono text-xs break-all max-w-[120px]">{r.id}</td>
                      <td className="px-4 py-2 font-medium">{r.title ?? '—'}</td>
                      <td className="px-4 py-2 text-xs">{r.category ?? '—'}</td>
                      <td className="px-4 py-2 text-xs opacity-80 max-w-xl">{r.preview || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredVaultRag.length && (
                <div className="p-8 text-center opacity-60">
                  {(neo4jVault?.ragEntries?.length ?? 0) === 0
                    ? 'No curated RAG rows yet — add entries in Case Logic, push vault, then refresh.'
                    : 'No rows match the search.'}
                </div>
              )}
            </div>
          </>
        )}

        {dataSource === 'neo4j' && neo4jTable === 'vault_vectors' && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                value={vaultSearch}
                onChange={(e) => setVaultSearch(e.target.value)}
                placeholder="Search embedded RAG chunks…"
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[560px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Chunk ID</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Text preview</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVaultVec.map((r) => (
                    <tr key={r.id} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-mono text-xs break-all max-w-[160px]">{r.id}</td>
                      <td className="px-4 py-2 text-xs">{r.chunkType ?? '—'}</td>
                      <td className="px-4 py-2 text-xs opacity-80 max-w-xl">{r.preview || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredVaultVec.length && (
                <div className="p-8 text-center opacity-60">
                  {(neo4jVault?.vectorChunks?.length ?? 0) === 0
                    ? 'No embedding RAG chunks yet — run Re-embed vault in Settings (RAG), push vault, then refresh.'
                    : 'No rows match the search.'}
                </div>
              )}
            </div>
          </>
        )}

        {dataSource === 'neo4j' && neo4jTable === 'vault_wikis' && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                value={vaultSearch}
                onChange={(e) => setVaultSearch(e.target.value)}
                placeholder="Search wikis…"
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[560px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">ID</th>
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Valuation</th>
                    <th className="px-4 py-3 font-semibold">Bio</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVaultWikis.map((r) => (
                    <tr key={r.id} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-mono text-xs break-all max-w-[120px]">{r.id}</td>
                      <td className="px-4 py-2 font-medium">{r.name ?? '—'}</td>
                      <td className="px-4 py-2 text-xs">{r.category ?? '—'}</td>
                      <td className="px-4 py-2 text-xs">{r.valuation ?? '—'}</td>
                      <td className="px-4 py-2 text-xs opacity-80 max-w-lg">{r.bioPreview || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredVaultWikis.length && (
                <div className="p-8 text-center opacity-60">
                  {(neo4jVault?.wikis?.length ?? 0) === 0
                    ? 'No wikis in Neo4j yet — push vault, then refresh.'
                    : 'No rows match the search.'}
                </div>
              )}
            </div>
          </>
        )}

        {dataSource === 'neo4j' && neo4jTable === 'vault_case' && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                value={vaultSearch}
                onChange={(e) => setVaultSearch(e.target.value)}
                placeholder="Search case notes…"
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[480px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Note ID</th>
                    <th className="px-4 py-3 font-semibold">Kind</th>
                    <th className="px-4 py-3 font-semibold">Text</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVaultCase.map((r) => (
                    <tr key={r.id} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-mono text-xs break-all max-w-[160px]">{r.id}</td>
                      <td className="px-4 py-2 text-xs">{r.kind ?? '—'}</td>
                      <td className="px-4 py-2 text-xs opacity-80 max-w-2xl">{r.preview || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredVaultCase.length && (
                <div className="p-8 text-center opacity-60">
                  {(neo4jVault?.caseNotes?.length ?? 0) === 0
                    ? 'No case notes yet — push vault, then refresh.'
                    : 'No rows match the search.'}
                </div>
              )}
            </div>
          </>
        )}

        {dataSource === 'neo4j' && neo4jTable === 'vault_signals' && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                value={vaultSearch}
                onChange={(e) => setVaultSearch(e.target.value)}
                placeholder="Search manual signals…"
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[560px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Key</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVaultSignals.map((r) => (
                    <tr key={r.id} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-mono text-xs break-all max-w-[200px]">{r.id}</td>
                      <td className="px-4 py-2 text-xs">{r.category ?? '—'}</td>
                      <td className="px-4 py-2 text-sm">{r.value ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredVaultSignals.length && (
                <div className="p-8 text-center opacity-60">
                  {(neo4jVault?.manualSignals?.length ?? 0) === 0
                    ? 'No signals in Neo4j yet — push vault, then refresh.'
                    : 'No rows match the search.'}
                </div>
              )}
            </div>
          </>
        )}

        {dataSource === 'neo4j' && neo4jTable === 'vault_bits' && (
          <>
            <div className="flex-shrink-0 flex flex-wrap items-center gap-2 mb-3">
              <Search size={18} className="opacity-60 flex-shrink-0" />
              <input
                type="text"
                value={vaultSearch}
                onChange={(e) => setVaultSearch(e.target.value)}
                placeholder="Search intel bits…"
                className={`flex-1 min-w-[200px] max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm min-w-[480px]">
                <thead className={`sticky top-0 z-10 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Key</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Preview</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVaultBits.map((r) => (
                    <tr key={r.id} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-mono text-xs break-all max-w-[200px]">{r.id}</td>
                      <td className="px-4 py-2 text-xs">{r.bitType ?? '—'}</td>
                      <td className="px-4 py-2 text-xs opacity-80 max-w-2xl">{r.preview || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredVaultBits.length && (
                <div className="p-8 text-center opacity-60">
                  {(neo4jVault?.informationBits?.length ?? 0) === 0
                    ? 'No intel bits in Neo4j yet — push vault, then refresh.'
                    : 'No rows match the search.'}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

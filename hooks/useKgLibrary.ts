import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import React from 'react';
import {
  type Neo4jExportNode,
  type Neo4jExportRel,
  type Neo4jVaultExportSnapshot,
} from '../services/neo4jBridgeService';
import { migrateVaultGraph, vaultMirrorTables } from '../services/graphStore/migrateVaultGraph';
import { publicAsset } from '../utils/publicAsset';
import type { CaseLogic, DocumentData, ForensicWiki, RagChunk } from '../types';
import type { SerializedGraphState } from '../services/GraphService';
import {
  fileGraphToKg,
  KG_STORAGE_KEY_FILE,
  KG_STORAGE_KEY_NEO4J,
  loadNeo4jFromStorage,
  pickNeo4jTableWithData,
  type KgGraph,
  type KgLibraryCanvasPayload,
  type KgRelationship,
  type Neo4jTable,
} from '../components/kg/kgLibraryModel';

export interface KgLibraryProps {
  isDarkMode: boolean;
  onImportToCanvas?: (payload: KgLibraryCanvasPayload) => void;
  onOpenSettings?: () => void;
  documents?: DocumentData[];
  wikis?: ForensicWiki[];
  ragChunks?: RagChunk[];
  caseLogic?: CaseLogic | null;
  graphSerialized?: SerializedGraphState | null;
}

export function useKgLibrary(props: KgLibraryProps) {
  const { isDarkMode, onImportToCanvas, onOpenSettings, documents = [], wikis = [], ragChunks = [], caseLogic = null, graphSerialized = null } = props;
  const [dataSource, setDataSource] = useState<'file' | 'neo4j'>('file');

  const [fileGraph, setFileGraph] = useState<KgGraph | null>(() => {
    try {
      const raw = localStorage.getItem(KG_STORAGE_KEY_FILE);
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
    fetch(publicAsset('kg_graph.json'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const nodes = Array.isArray(data.nodes) ? data.nodes : [];
        const relationships = Array.isArray(data.relationships) ? data.relationships : [];
        if (!nodes.length && !relationships.length) return;
        const g = fileGraphToKg({ nodes, relationships });
        setFileGraph(g);
        localStorage.setItem(KG_STORAGE_KEY_FILE, JSON.stringify(g));
      })
      .catch(() => {});
  }, [fileGraph]);

  const saveFileToStorage = useCallback((g: KgGraph | null) => {
    if (g) localStorage.setItem(KG_STORAGE_KEY_FILE, JSON.stringify(g));
    else localStorage.removeItem(KG_STORAGE_KEY_FILE);
  }, []);

  const saveNeo4jToStorage = useCallback((g: KgGraph | null, vault: Neo4jVaultExportSnapshot | null) => {
    const hasGraph = g && ((g.nodes?.length || 0) > 0 || (g.relationships?.length || 0) > 0);
    const hasVault =
      vault && Object.values(vault).some((arr) => Array.isArray(arr) && arr.length > 0);
    if (!hasGraph && !hasVault) {
      try {
        localStorage.removeItem(KG_STORAGE_KEY_NEO4J);
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      localStorage.setItem(
        KG_STORAGE_KEY_NEO4J,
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

  const refreshFromVault = useCallback(() => {
    setNeo4jLoading(true);
    setNeo4jError(null);
    try {
      const migrated = migrateVaultGraph(documents, graphSerialized, wikis);
      const g: KgGraph = {
        nodes: migrated.snapshot.nodes.map((node) => ({
          id: node.id,
          name: node.label,
          type: node.type,
          docIds: node.evidenceDocIds,
          source_file: node.evidenceDocIds.length > 0 ? node.evidenceDocIds.join(', ') : undefined,
        })),
        relationships: migrated.snapshot.edges.map((edge) => ({
          source: edge.source,
          target: edge.target,
          type: edge.type,
          evidence: edge.evidence,
        })),
      };
      const vault = vaultMirrorTables(documents, ragChunks, wikis, caseLogic) as Neo4jVaultExportSnapshot;
      setNeo4jGraph(g);
      setNeo4jVault(vault);
      saveNeo4jToStorage(g, vault);
      setNeo4jLimits(null);
      setDataSource('neo4j');
      const exportNodes: Neo4jExportNode[] = g.nodes.map((node) => ({
        id: node.id || '',
        name: node.name || '',
        type: node.type,
        docIds: node.docIds,
      }));
      const exportRels: Neo4jExportRel[] = g.relationships.map((rel) => ({
        source: rel.source || '',
        target: rel.target || '',
        type: rel.type,
        evidence: rel.evidence,
      }));
      setNeo4jTable(pickNeo4jTableWithData(exportNodes, exportRels, vault));
      setSelectedNodeIds(new Set());
      setSelectedRelKeys(new Set());
    } catch (error) {
      setNeo4jError(error instanceof Error ? error.message : String(error));
    } finally {
      setNeo4jLoading(false);
    }
  }, [caseLogic, documents, graphSerialized, ragChunks, saveNeo4jToStorage, wikis]);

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

  return {
    isDarkMode,
    onImportToCanvas,
    onOpenSettings,
    dataSource,
    setDataSource,
    fileGraph,
    setFileGraph,
    neo4jGraph,
    setNeo4jGraph,
    neo4jVault,
    setNeo4jVault,
    neo4jTable,
    setNeo4jTable,
    neo4jLoading,
    setNeo4jLoading,
    neo4jError,
    setNeo4jError,
    neo4jLimits,
    setNeo4jLimits,
    graph,
    nodeSearch,
    setNodeSearch,
    relSearch,
    setRelSearch,
    vaultSearch,
    setVaultSearch,
    activeTable,
    setActiveTable,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedRelKeys,
    setSelectedRelKeys,
    fileInputRef,
    saveFileToStorage,
    saveNeo4jToStorage,
    handleFileLoad,
    clearCurrentSource,
    refreshFromVault,
    refreshFromNeo4j: refreshFromVault,
    filteredNodes,
    filteredRels,
    qv,
    filteredVaultDocs,
    filteredVaultRag,
    filteredVaultVec,
    filteredVaultWikis,
    filteredVaultCase,
    filteredVaultSignals,
    filteredVaultBits,
    showGraphNodes,
    showGraphRels,
    relRowKey,
    toggleNodeSelect,
    toggleRelSelect,
    selectAllFilteredNodes,
    selectAllFilteredRels,
    handleOpenOnCanvas,
    showCanvasImport,
    base,
    card,
    input,
    tableHead,
    tableRow,
    showDocCol,
    showEvidenceCol,
  };
}

export type KgLibraryState = ReturnType<typeof useKgLibrary>;

/**
 * Graph library: spreadsheet of the local JSON graph.
 * kg_extractor can write that JSON. Neo4j tables render only when Advanced is on.
 */
import React from 'react';
import { Search, FileJson, Trash2, RefreshCw, Database, LayoutGrid, ExternalLink } from 'lucide-react';
import { getNeo4jBridgeUrl } from '../services/neo4jBridgeService';
import { isAdvancedGraphEnabled } from '../services/advancedGraph';
import { useKgLibrary } from '../hooks/useKgLibrary';
import { KgGraphTables } from './kg/KgGraphTables';
import { KgVaultTables } from './kg/KgVaultTables';
export type { KgLibraryCanvasPayload } from './kg/kgLibraryModel';

export default function KgLibraryView(props: {
  isDarkMode: boolean;
  onImportToCanvas?: (payload: import('./kg/kgLibraryModel').KgLibraryCanvasPayload) => void;
  onOpenSettings?: () => void;
}) {
  const kg = useKgLibrary(props);
  const {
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
    refreshFromNeo4j,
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
  } = kg;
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
          {isAdvancedGraphEnabled() && (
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
          )}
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
            Use <strong>Load JSON</strong> for a kg_extractor export. A bundled <code>kg_graph.json</code> loads here automatically when the library is empty. Neo4j is under Settings → Advanced.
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
        <KgGraphTables kg={kg} />
        <KgVaultTables kg={kg} />
      </div>
    </div>
  );
}

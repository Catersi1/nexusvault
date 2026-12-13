import React from 'react';
import { Search } from 'lucide-react';
import type { KgLibraryState } from '../../hooks/useKgLibrary';

export function KgGraphTables({ kg }: { kg: KgLibraryState }) {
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
    <>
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
    </>
  );
}

import React from 'react';
import { Search } from 'lucide-react';
import type { KgLibraryState } from '../../hooks/useKgLibrary';

export function KgVaultTables({ kg }: { kg: KgLibraryState }) {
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
    </>
  );
}

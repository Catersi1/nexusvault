import React from 'react';
import {
  Shield, Languages, HardDrive, BookMarked, Activity, Bug, Zap, RefreshCw, Archive,
} from 'lucide-react';
import CostEstimator from '../CostEstimator';
import {
  probeRagXenovaEmbedder,
  resetRagEmbedder,
} from '../../services/RagService';
import {
  LS_XENOVA_ALLOW_REMOTE,
  LS_XENOVA_LOCAL_MODEL_PATH,
  LS_XENOVA_MODEL_FILE_NAME,
  getEffectiveAllowRemoteModels,
  getEffectiveLocalModelPath,
  clearXenovaLocalStorageOverrides,
} from '../../services/transformersEnvSetup';
import {
  LS_RAG_EMBED_BACKEND,
  LS_RAG_LMSTUDIO_EMBED_MODEL,
} from '../../services/ragEmbeddingConfig';
import type { SettingsController } from '../../hooks/useSettingsController';

export function RagSettingsSection({ session }: { session: SettingsController }) {
  const {
    onExport,
    onImport,
    onClearVault,
    onSelectKey,
    hasApiKey,
    isDarkMode,
    toggleDarkMode,
    onForceMirrorSync,
    systemIssues,
    onClearSystemIssues,
    autoGraphEnabled,
    ragEnabled,
    onReEmbedVault,
    onRagDebugQuery,
    autoTranslateTagalog,
    maxTranslationChunkSize,
    minimizeApiCalls,
    apiCallsSession,
    autoNeo4jSync,
    setAutoNeo4jSync,
    onPushVaultToNeo4j,
    persistenceHealth,
    setPersistenceHealth,
    ragEmbedding,
    setRagEmbedding,
    ragDebugQuery,
    setRagDebugQuery,
    ragDebugResult,
    setRagDebugResult,
    ragDebugLoading,
    setRagDebugLoading,
    neo4jBridgeUrl,
    setNeo4jBridgeUrlState,
    neo4jBridgeApiKey,
    setNeo4jBridgeApiKeyState,
    neo4jBridgeSaved,
    setNeo4jBridgeSaved,
    neo4jHealthStatus,
    setNeo4jHealthStatus,
    neo4jHealthMsg,
    setNeo4jHealthMsg,
    neo4jVaultSyncing,
    setNeo4jVaultSyncing,
    neo4jVaultSyncMsg,
    setNeo4jVaultSyncMsg,
    llmProvider,
    setLlmProvider,
    ollamaModel,
    setOllamaModel,
    ollamaModels,
    setOllamaModels,
    ollamaStatus,
    setOllamaStatus,
    localApiUrl,
    setLocalApiUrl,
    localApiUrlSaved,
    setLocalApiUrlSaved,
    lmStudioStatus,
    setLmStudioStatus,
    lmStudioError,
    setLmStudioError,
    warnOtherTab,
    setWarnOtherTab,
    advancedGraph,
    setAdvancedGraph,
    webLlmOn,
    setWebLlmOn,
    grokApiKey,
    setGrokApiKey,
    kimiApiKey,
    setKimiApiKey,
    claudeApiKey,
    setClaudeApiKey,
    openProviderGuide,
    setOpenProviderGuide,
    xenovaLocalOnly,
    setXenovaLocalOnly,
    xenovaModelBaseUrl,
    setXenovaModelBaseUrl,
    xenovaOnnxFile,
    setXenovaOnnxFile,
    xenovaSettingsHint,
    setXenovaSettingsHint,
    ragXenovaSnap,
    setRagXenovaSnap,
    ragIndexedChunks,
    setRagIndexedChunks,
    ragProbeLoading,
    setRagProbeLoading,
    ragProbeMessage,
    setRagProbeMessage,
    ragEmbedBackend,
    setRagEmbedBackend,
    ragLmStudioEmbedModelDraft,
    setRagLmStudioEmbedModelDraft,
    refreshRagXenovaStatus,
    flushXenovaPipelines,
    checkLmStudio,
    handleLLMProviderChange,
    handleOllamaModelChange,
    checkOllama,
    handleLocalApiUrlSave,
    VERSION_LOG,
    APP_DESCRIPTION,
    FEATURES,
    setAutoGraphEnabled,
    setRagEnabled,
    maxRagChunks,
    setMaxRagChunks,
    setAutoTranslateTagalog,
    showTranslationProgress,
    setShowTranslationProgress,
    setMaxTranslationChunkSize,
    setMinimizeApiCalls,
    deepAiScanEnabled,
    setDeepAiScanEnabled,
    onResetApiCallsSession,
  } = session;
  return (
    <>
           {/* RAG for LM Studio */}
           <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-2 mb-3">
               <BookMarked size={18} /> RAG for LM Studio
             </h3>
             <p className="text-[10px] text-slate-500 mb-3">
               Retrieval-augmented context for Run AI / Synthesize / profiles. Choose <strong className="font-bold">LM Studio</strong> to use your local server at <code className="text-[9px]">127.0.0.1:1234</code> (<code className="text-[9px]">/v1/embeddings</code>), or <strong className="font-bold">in-browser Xenova</strong> (see Offline Xenova above).
             </p>
             <div className={`mb-4 rounded-xl border p-3 space-y-3 ${isDarkMode ? 'bg-slate-950/40 border-slate-700' : 'bg-white border-slate-200'}`}>
               <p className="text-[10px] font-black uppercase text-slate-500">RAG embedding source</p>
               <label className={`flex items-start gap-2 cursor-pointer ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                 <input
                   type="radio"
                   name="rag-embed-backend"
                   className="mt-1"
                   checked={ragEmbedBackend === 'lmstudio'}
                   onChange={() => {
                     try {
                       localStorage.setItem(LS_RAG_EMBED_BACKEND, 'lmstudio');
                     } catch { /* ignore */ }
                     setRagEmbedBackend('lmstudio');
                     resetRagEmbedder();
                     void refreshRagXenovaStatus();
                     setRagProbeMessage('Using LM Studio /v1/embeddings. Set Local API URL below if needed, load an embedding model, then Test connection.');
                   }}
                 />
                 <span className="text-sm font-bold leading-snug">
                   LM Studio (local server){' '}
                   <span className="block text-[9px] font-normal text-slate-500 font-medium mt-0.5">
                     Uses the same Local API URL as Run AI (e.g. http://127.0.0.1:1234/v1). Load an <strong>embedding</strong> model in LM Studio and start the server.
                   </span>
                 </span>
               </label>
               <label className={`flex items-start gap-2 cursor-pointer ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                 <input
                   type="radio"
                   name="rag-embed-backend"
                   className="mt-1"
                   checked={ragEmbedBackend === 'xenova'}
                   onChange={() => {
                     try {
                       localStorage.setItem(LS_RAG_EMBED_BACKEND, 'xenova');
                     } catch { /* ignore */ }
                     setRagEmbedBackend('xenova');
                     resetRagEmbedder();
                     void refreshRagXenovaStatus();
                     setRagProbeMessage('Using in-browser Xenova MiniLM. Re-embed vault if you previously used LM Studio (vector size may differ).');
                   }}
                 />
                 <span className="text-sm font-bold leading-snug">
                   In-browser (Xenova MiniLM){' '}
                   <span className="block text-[9px] font-normal text-slate-500 font-medium mt-0.5">
                     No LM Studio required; uses Offline Xenova models settings above.
                   </span>
                 </span>
               </label>
               {ragEmbedBackend === 'lmstudio' && (
                 <div className="pt-2 border-t border-slate-500/15 space-y-2">
                   <label className="block text-[10px] font-bold uppercase text-slate-500">Optional embedding model id</label>
                   <div className="flex flex-wrap gap-2 items-center">
                     <input
                       type="text"
                       value={ragLmStudioEmbedModelDraft}
                       onChange={(e) => setRagLmStudioEmbedModelDraft(e.target.value)}
                       placeholder="e.g. text-embedding-nomic-embed-text-v1.5"
                       className={`flex-1 min-w-[12rem] py-2 px-3 rounded-lg text-sm border font-mono ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-300'}`}
                     />
                     <button
                       type="button"
                       onClick={() => {
                         try {
                           const v = ragLmStudioEmbedModelDraft.trim();
                           if (v) localStorage.setItem(LS_RAG_LMSTUDIO_EMBED_MODEL, v);
                           else localStorage.removeItem(LS_RAG_LMSTUDIO_EMBED_MODEL);
                         } catch { /* ignore */ }
                         resetRagEmbedder();
                         void refreshRagXenovaStatus();
                         setRagProbeMessage('Model id saved. Run Test connection again.');
                       }}
                       className="py-2 px-3 rounded-lg bg-violet-600 text-white text-[9px] font-black uppercase"
                     >
                       Save
                     </button>
                   </div>
                   <p className="text-[9px] text-slate-500">Empty = LM Studio uses whichever embedding model is currently loaded.</p>
                 </div>
               )}
             </div>
             {(() => {
               const ragEmbedConnected =
                 ragXenovaSnap.backend === 'xenova'
                   ? ragXenovaSnap.status === 'ready'
                   : ragXenovaSnap.status !== 'loading' &&
                     ragXenovaSnap.status !== 'error' &&
                     ragXenovaSnap.lastVectorDims != null;
               const ragDotClass =
                 ragXenovaSnap.status === 'error'
                   ? 'bg-rose-500'
                   : ragXenovaSnap.status === 'loading'
                     ? 'bg-amber-400 animate-pulse'
                     : ragEmbedConnected
                       ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]'
                       : 'bg-slate-400';
               const ragStatusLabel =
                 ragXenovaSnap.status === 'error'
                   ? 'Error'
                   : ragXenovaSnap.status === 'loading'
                     ? 'Loading…'
                     : ragEmbedConnected
                       ? 'Connected'
                       : 'Idle';
               return (
             <div className={`mb-4 rounded-xl border p-3 ${isDarkMode ? 'bg-slate-950/50 border-slate-700' : 'bg-white border-slate-200'}`}>
               <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                 <span className="text-[10px] font-black uppercase tracking-wide text-slate-500 flex items-center gap-2">
                   <Activity size={14} className="text-indigo-500 shrink-0" /> RAG ↔{' '}
                   {ragXenovaSnap.backend === 'lmstudio' ? 'LM Studio' : 'Xenova'}
                 </span>
                 <button
                   type="button"
                   disabled={ragProbeLoading}
                   onClick={async () => {
                     setRagProbeLoading(true);
                     setRagProbeMessage(null);
                     try {
                       const r = await probeRagXenovaEmbedder();
                       setRagProbeMessage(r.ok ? r.message : `Failed: ${r.message}`);
                       await refreshRagXenovaStatus();
                     } finally {
                       setRagProbeLoading(false);
                     }
                   }}
                   className="py-1.5 px-3 rounded-lg bg-indigo-600 text-white text-[9px] font-black uppercase tracking-wide hover:bg-indigo-500 disabled:opacity-50 flex items-center gap-1.5"
                 >
                   {ragProbeLoading ? <RefreshCw size={12} className="animate-spin" /> : null}
                   Test connection
                 </button>
               </div>
               <div className="flex items-center gap-2 flex-wrap">
                 <span
                   className={`w-2.5 h-2.5 rounded-full shrink-0 ${ragDotClass}`}
                   title={
                     ragXenovaSnap.backend === 'xenova' && ragXenovaSnap.hasEmbedderCached
                       ? 'MiniLM embedder cached in memory'
                       : 'Run Test connection to verify'
                   }
                 />
                 <span className={`text-sm font-bold ${isDarkMode ? 'text-slate-100' : 'text-slate-800'}`}>{ragStatusLabel}</span>
                 {ragXenovaSnap.lastVectorDims != null && (
                   <span className="text-[10px] font-mono text-slate-500">({ragXenovaSnap.lastVectorDims}d vector)</span>
                 )}
               </div>
               <p className="text-[9px] text-slate-500 mt-2 leading-relaxed">
                 <span className="font-bold text-slate-600 dark:text-slate-400">{ragXenovaSnap.embedModel}</span>
                 {ragXenovaSnap.backend === 'lmstudio' ? (
                   <>
                     {' · '}
                     <code className="text-[8px] bg-slate-500/10 px-1 rounded break-all">{ragXenovaSnap.lmStudioEmbeddingsUrl || '—'}</code>
                   </>
                 ) : (
                   <>
                     {' · '}
                     {getEffectiveAllowRemoteModels() ? (
                       <span className="text-sky-600 dark:text-sky-400 font-bold">Hub OK</span>
                     ) : (
                       <span className="text-amber-700 dark:text-amber-400 font-bold">Local only</span>
                     )}
                     {' · '}
                     <code className="text-[8px] bg-slate-500/10 px-1 rounded">{getEffectiveLocalModelPath()}</code>
                   </>
                 )}
                 {ragIndexedChunks !== null && (
                   <>
                     {' · '}
                     <span className="font-bold text-slate-600 dark:text-slate-400">{ragIndexedChunks}</span> chunks indexed
                   </>
                 )}
               </p>
               {ragXenovaSnap.status === 'error' && ragXenovaSnap.lastError && (
                 <p className="text-[9px] text-rose-600 dark:text-rose-400 mt-1 break-words">{ragXenovaSnap.lastError}</p>
               )}
               {ragProbeMessage && (
                 <p
                   className={`text-[9px] font-bold mt-2 ${
                     ragProbeMessage.startsWith('Failed') ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                   }`}
                 >
                   {ragProbeMessage}
                 </p>
               )}
             </div>
               );
             })()}
             {setRagEnabled && (
               <label className="flex items-center gap-3 cursor-pointer mb-4">
                 <input
                   type="checkbox"
                   checked={ragEnabled ?? true}
                   onChange={(e) => setRagEnabled(e.target.checked)}
                   className="w-5 h-5 rounded border-2 border-indigo-500 text-indigo-600 focus:ring-indigo-500"
                 />
                 <span className={`text-sm font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>Enable RAG for LM Studio</span>
               </label>
             )}
             {setMaxRagChunks && (
               <div className="mb-4">
                 <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Max retrieved chunks</label>
                 <div className="flex items-center gap-3">
                   <input
                     type="range"
                     min={3}
                     max={15}
                     value={maxRagChunks ?? 8}
                     onChange={(e) => setMaxRagChunks(Number(e.target.value))}
                     className="flex-1 h-2 rounded-lg appearance-none bg-slate-300 dark:bg-slate-600"
                   />
                   <span className="text-sm font-mono w-8">{maxRagChunks ?? 8}</span>
                 </div>
               </div>
             )}
             {onReEmbedVault && (
               <div className="mb-4">
                 <button
                   type="button"
                   onClick={async () => {
                     setRagEmbedding(true);
                     try {
                       await onReEmbedVault();
                     } finally {
                       setRagEmbedding(false);
                       await refreshRagXenovaStatus();
                     }
                   }}
                   disabled={ragEmbedding}
                   className="py-2.5 px-5 rounded-lg bg-amber-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-amber-500 disabled:opacity-50 flex items-center gap-2"
                 >
                   {ragEmbedding ? <RefreshCw size={14} className="animate-spin" /> : <Archive size={14} />}
                   Re-embed vault
                 </button>
                 <p className="text-[9px] text-slate-500 mt-1">
                   Chunk and embed aiContext, text, signals, wikis, timeline, hypothesis.
                   {ragEmbedBackend === 'lmstudio'
                     ? ' Embeddings go through LM Studio (ensure an embedding model is loaded).'
                     : ' First Xenova run may download MiniLM (~23MB) unless using local-only files.'}
                 </p>
               </div>
             )}
             {onRagDebugQuery && (
               <div className="pt-4 border-t border-slate-500/20">
                 <h4 className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-2 mb-2">
                   <Bug size={14} /> RAG Debug
                 </h4>
                 <div className="flex gap-2 mb-2">
                   <input
                     type="text"
                     value={ragDebugQuery}
                     onChange={(e) => setRagDebugQuery(e.target.value)}
                     placeholder="Query to retrieve chunks..."
                     className={`flex-1 py-2 px-3 rounded-lg text-sm border ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-300'}`}
                   />
                   <button
                     type="button"
                     onClick={async () => {
                       if (!ragDebugQuery.trim()) return;
                       setRagDebugLoading(true);
                       setRagDebugResult(null);
                       try {
                         const r = await onRagDebugQuery(ragDebugQuery.trim());
                         setRagDebugResult(r);
                       } finally {
                         setRagDebugLoading(false);
                       }
                     }}
                     disabled={ragDebugLoading}
                     className="py-2 px-4 rounded-lg bg-slate-600 text-white text-[10px] font-bold uppercase disabled:opacity-50"
                   >
                     {ragDebugLoading ? '…' : 'Run'}
                   </button>
                 </div>
                 {ragDebugResult && (
                   <div className={`rounded-lg border p-3 max-h-48 overflow-y-auto text-[10px] ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-slate-50 border-slate-200'}`}>
                     <p className="font-bold mb-2">{ragDebugResult.chunks.length} chunk(s)</p>
                     {ragDebugResult.chunks.map((c, i) => (
                       <div key={c.id} className="mb-2 pb-2 border-b border-slate-500/20 last:border-0">
                         <span className="text-slate-500">[{c.metadata.type}]</span> {c.text.slice(0, 120)}…
                       </div>
                     ))}
                   </div>
                 )}
               </div>
             )}
             </section>
    </>
  );
}

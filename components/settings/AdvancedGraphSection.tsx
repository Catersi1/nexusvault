import React from 'react';
import {
  Settings, Download, Upload, Trash2,
  ShieldAlert, Database, Cpu, Key,
  Moon, Sun, ExternalLink, History,
  ShieldCheck, HeartPulse, ListChecks, Activity,
  CheckCircle2, ImageIcon, Monitor, Zap, Globe, Mic, Search, Network,
  AlertTriangle, Archive, RefreshCw, Layers, Server, Info, FileText, Terminal, BookMarked, Bug, Languages, Shield, Info as InfoIcon,
  HardDrive
} from 'lucide-react';
import { isWebLlmEnabled, setWebLlmEnabled, LLM_PROVIDER_KEY, OLLAMA_MODEL_KEY, type LLMProvider } from '../../services/ollamaService';
import { setAdvancedGraphEnabled } from '../../services/advancedGraph';
import { setGrokApiKeyInStorage } from '../../services/GrokService';
import { setKimiApiKeyInStorage } from '../../services/KimiService';
import { setClaudeApiKeyInStorage } from '../../services/ClaudeService';
import {
  resolveNeo4jBridgeUrlForFetch,
  setNeo4jBridgeUrl,
  setNeo4jBridgeApiKey,
  neo4jBridgeHealth,
  writeNeo4jHealthSnapshot,
  readNeo4jHealthSnapshot,
  formatNeo4jHealthSnapshotMessage,
} from '../../services/neo4jBridgeService';

import type { SettingsController } from '../../hooks/useSettingsController';

export function AdvancedGraphSection({ session }: { session: SettingsController }) {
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
           <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 flex items-center gap-2 mb-3">
               Advanced
             </h3>
             <p className="text-[10px] text-slate-500 mb-4 leading-relaxed">
               The in-browser graph is the source of truth for a local investigation. Neo4j and in-browser WebLLM stay out of the way until you turn them on. <code className="font-mono">kg_extractor/</code> is an optional Python side tool that can write JSON for the Graph library; it is not required.
             </p>
             <label className="flex items-center justify-between gap-4 mb-3 cursor-pointer">
               <span className="text-[10px] font-black uppercase">Show Neo4j bridge</span>
               <input
                 type="checkbox"
                 checked={advancedGraph}
                 onChange={(e) => {
                   setAdvancedGraph(e.target.checked);
                   setAdvancedGraphEnabled(e.target.checked);
                 }}
                 className="rounded border-slate-400 text-indigo-600"
               />
             </label>
             <label className="flex items-center justify-between gap-4 cursor-pointer">
               <span className="text-[10px] font-black uppercase">Enable in-browser WebLLM</span>
               <input
                 type="checkbox"
                 checked={webLlmOn}
                 onChange={(e) => {
                   setWebLlmOn(e.target.checked);
                   setWebLlmEnabled(e.target.checked);
                 }}
                 className="rounded border-slate-400 text-indigo-600"
               />
             </label>
             <p className="text-[9px] text-slate-500 mt-2">WebLLM needs WebGPU and a large model download. It then appears as a Run AI provider. You can also set <code className="font-mono">VITE_ENABLE_WEBLLM=true</code>.</p>
           </section>

           {(advancedGraph || autoNeo4jSync) && (
           <>
           {/* Neo4j bridge (Graph library tab) */}
           <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-cyan-600 dark:text-cyan-400 flex items-center gap-2 mb-3">
               <Network size={18} /> Neo4j bridge (Graph library)
             </h3>
             <p className="text-[10px] text-slate-500 mb-4">
               The browser cannot speak Bolt directly. Run <code className="font-mono bg-slate-800/50 px-1 rounded">NEO4J_PASSWORD=… npm run neo4j-bridge</code> on this machine (Neo4j must be running). <strong>Dev / preview on port 3000:</strong> if the URL is empty or <code className="font-mono">127.0.0.1:4747</code>, requests use the Vite proxy <code className="font-mono">/neo4j-bridge</code> (avoids CORS). Connection status is saved and shown here after you test or after auto-sync. Optional API key if <code className="font-mono">NEO4J_BRIDGE_API_KEY</code> is set on the bridge.
             </p>
             <div className="flex flex-col sm:flex-row flex-wrap gap-4">
               <div className="flex-1 min-w-[220px]">
                 <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1">Bridge base URL</label>
                 <input
                   type="text"
                   value={neo4jBridgeUrl}
                   onChange={(e) => setNeo4jBridgeUrlState(e.target.value)}
                   placeholder="Empty = dev proxy (/neo4j-bridge) or http://127.0.0.1:4747"
                   className={`w-full py-2.5 px-3 rounded-lg text-sm font-medium border-2 ${isDarkMode ? 'bg-slate-950 border-slate-600 text-white' : 'bg-white border-slate-300 text-slate-900'}`}
                 />
               </div>
               <div className="flex-1 min-w-[200px]">
                 <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1">API key (optional)</label>
                 <input
                   type="password"
                   autoComplete="off"
                   value={neo4jBridgeApiKey}
                   onChange={(e) => setNeo4jBridgeApiKeyState(e.target.value)}
                   placeholder="If NEO4J_BRIDGE_API_KEY is set on bridge"
                   className={`w-full py-2.5 px-3 rounded-lg text-sm font-medium border-2 ${isDarkMode ? 'bg-slate-950 border-slate-600 text-white' : 'bg-white border-slate-300 text-slate-900'}`}
                 />
               </div>
             </div>
             <div className="flex flex-wrap items-center gap-3 mt-4">
               <button
                 type="button"
                 onClick={() => {
                   setNeo4jBridgeUrl(neo4jBridgeUrl.trim());
                   setNeo4jBridgeApiKey(neo4jBridgeApiKey.trim());
                   setNeo4jBridgeSaved(true);
                   setTimeout(() => setNeo4jBridgeSaved(false), 2000);
                 }}
                 className="py-2.5 px-5 rounded-lg bg-cyan-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-cyan-500"
               >
                 Save bridge settings
               </button>
               <button
                 type="button"
                 disabled={neo4jHealthStatus === 'checking'}
                 onClick={async () => {
                   setNeo4jHealthStatus('checking');
                   setNeo4jHealthMsg('Checking…');
                   const fetchBase = resolveNeo4jBridgeUrlForFetch(neo4jBridgeUrl);
                   const r = await neo4jBridgeHealth(fetchBase);
                   const message = r.ok
                     ? r.neo4jUri
                       ? `Connected — Neo4j ${r.neo4jUri}`
                       : 'Bridge OK'
                     : r.error || 'Failed';
                   writeNeo4jHealthSnapshot({
                     ok: r.ok,
                     message,
                     neo4jUri: r.neo4jUri,
                     fetchBase,
                     at: Date.now(),
                   });
                   const snap = readNeo4jHealthSnapshot();
                   setNeo4jHealthStatus(r.ok ? 'ok' : 'error');
                   setNeo4jHealthMsg(snap ? formatNeo4jHealthSnapshotMessage(snap) : message);
                 }}
                 className="py-2.5 px-5 rounded-lg border-2 border-cyan-600 text-cyan-600 dark:text-cyan-400 text-[10px] font-black uppercase disabled:opacity-50"
               >
                 {neo4jHealthStatus === 'checking' ? 'Testing…' : 'Test connection'}
               </button>
               {neo4jBridgeSaved && <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400">Saved</span>}
             </div>
             {(neo4jHealthStatus !== 'idle' || neo4jHealthMsg) && (
               <div
                 className={`mt-3 p-3 rounded-xl border text-[10px] font-medium ${
                   neo4jHealthStatus === 'checking'
                     ? isDarkMode
                       ? 'bg-slate-900/80 border-slate-600 text-slate-300'
                       : 'bg-slate-100 border-slate-300 text-slate-700'
                     : neo4jHealthStatus === 'ok'
                       ? isDarkMode
                         ? 'bg-emerald-950/40 border-emerald-600/40 text-emerald-300'
                         : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                       : isDarkMode
                         ? 'bg-rose-950/30 border-rose-600/40 text-rose-300'
                         : 'bg-rose-50 border-rose-200 text-rose-800'
                 }`}
               >
                 <span className="font-black uppercase tracking-widest block mb-1 opacity-80">Neo4j bridge status</span>
                 {neo4jHealthMsg || (neo4jHealthStatus === 'idle' ? 'Not checked yet — click Test connection.' : '')}
               </div>
             )}
             {onPushVaultToNeo4j && (
               <div className="mt-6 pt-4 border-t border-cyan-500/25">
                 <h4 className="text-[10px] font-black uppercase tracking-widest text-cyan-600 dark:text-cyan-400 mb-2">
                   Vault → Neo4j (internal DB mirror)
                 </h4>
                 <p className="text-[10px] text-slate-500 mb-3">
                   Sends documents (excerpts + summaries), Case Logic curated RAG, embedded RAG chunks from IndexedDB, Intelligence Wikis, manual signals, intel bits, case notes, and the knowledge graph (<code className="font-mono">GraphNode</code> / <code className="font-mono">GRAPH_REL</code>) to Neo4j. Labels include{' '}
                   <code className="font-mono text-[9px]">NexusDocument</code>,{' '}
                   <code className="font-mono text-[9px]">NexusRagEntry</code>,{' '}
                   <code className="font-mono text-[9px]">NexusVectorChunk</code>,{' '}
                   <code className="font-mono text-[9px]">NexusWiki</code>, etc. Re-run anytime; rows are merged by id.
                 </p>
                 <button
                   type="button"
                   disabled={neo4jVaultSyncing}
                   onClick={async () => {
                     setNeo4jVaultSyncMsg(null);
                     setNeo4jVaultSyncing(true);
                     try {
                       const r = await onPushVaultToNeo4j();
                       const fb = resolveNeo4jBridgeUrlForFetch(neo4jBridgeUrl);
                       if (r.ok && r.counts) {
                         setNeo4jVaultSyncMsg(
                           `OK — ${Object.entries(r.counts)
                             .map(([k, v]) => `${k}: ${v}`)
                             .join(' · ')}`
                         );
                         writeNeo4jHealthSnapshot({
                           ok: true,
                           message: 'Vault push completed',
                           fetchBase: fb,
                           at: Date.now(),
                         });
                         const snap = readNeo4jHealthSnapshot();
                         if (snap) {
                           setNeo4jHealthStatus('ok');
                           setNeo4jHealthMsg(formatNeo4jHealthSnapshotMessage(snap));
                         }
                       } else {
                         setNeo4jVaultSyncMsg(r.error || 'Sync failed');
                         writeNeo4jHealthSnapshot({
                           ok: false,
                           message: r.error || 'Vault push failed',
                           fetchBase: fb,
                           at: Date.now(),
                         });
                         const snap = readNeo4jHealthSnapshot();
                         if (snap) {
                           setNeo4jHealthStatus('error');
                           setNeo4jHealthMsg(formatNeo4jHealthSnapshotMessage(snap));
                         }
                       }
                     } catch (e) {
                       setNeo4jVaultSyncMsg(e instanceof Error ? e.message : String(e));
                     } finally {
                       setNeo4jVaultSyncing(false);
                     }
                   }}
                   className="py-2.5 px-5 rounded-lg bg-teal-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-teal-500 disabled:opacity-50"
                 >
                   {neo4jVaultSyncing ? 'Pushing vault…' : 'Push vault + RAG to Neo4j'}
                 </button>
                 {neo4jVaultSyncMsg && (
                   <p
                     className={`text-[10px] mt-3 font-mono break-all ${neo4jVaultSyncMsg.startsWith('OK') ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                   >
                     {neo4jVaultSyncMsg}
                   </p>
                 )}
                 {setAutoNeo4jSync && (
                   <label className="flex items-start gap-3 cursor-pointer mt-5 pt-4 border-t border-cyan-500/20">
                     <input
                       type="checkbox"
                       className="w-5 h-5 mt-0.5 rounded border-2 border-cyan-500 text-cyan-600 focus:ring-cyan-500 shrink-0"
                       checked={autoNeo4jSync}
                       onChange={(e) => setAutoNeo4jSync(e.target.checked)}
                     />
                     <span>
                       <span className={`text-sm font-bold block ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                         Automatically sync vault to Neo4j
                       </span>
                       <span className="text-[10px] text-slate-500 block mt-1">
                         About 50 seconds after you stop changing documents, RAG, wikis, case logic, or the knowledge graph, Nexus pushes the full vault mirror (same as the button above). Requires the bridge running; failures appear under <strong>System issues</strong>. Turn off if you only use Neo4j occasionally.
                       </span>
                     </span>
                   </label>
                 )}
               </div>
             )}
           </section>
           </>
           )}
    </>
  );
}

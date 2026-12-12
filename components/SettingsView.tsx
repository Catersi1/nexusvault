
import React, { useEffect, useState } from 'react';
import { useSettingsController } from '../hooks/useSettingsController';
import { AdvancedGraphSection } from './settings/AdvancedGraphSection';
import { LlmProviderSection } from './settings/LlmProviderSection';
import { VaultIntegritySection } from './settings/VaultIntegritySection';
import { MinimizeApiSection } from './settings/MinimizeApiSection';
import { TagalogSection } from './settings/TagalogSection';
import { XenovaModelsSection } from './settings/XenovaModelsSection';
import { RagSettingsSection } from './settings/RagSettingsSection';
import { 
  Settings, Download, Upload, Trash2, 
  ShieldAlert, Database, Cpu, Key,
  Moon, Sun, ExternalLink, History,
  ShieldCheck, HeartPulse, ListChecks, Activity,
  CheckCircle2, ImageIcon, Monitor, Zap, Globe, Mic, Search, Network,
  AlertTriangle, Archive, RefreshCw, Layers, Server, Info, FileText, Terminal, BookMarked, Bug, Languages, Shield, Info as InfoIcon,
  HardDrive
} from 'lucide-react';
import type { RagRetrieveResult, RagXenovaConnectionSnapshot } from '../services/RagService';
import {
  getRagXenovaConnectionSnapshot,
  probeRagXenovaEmbedder,
  resetRagEmbedder,
} from '../services/RagService';
import { resetApiCallsSession } from '../utils/llmCacheUtils';
import CHEATSHEET_RAW from '../CHEATSHEET.md?raw';
import { VaultService } from '../services/vaultService';
import { ollamaAvailable, ollamaListModels, getLLMProvider, getOllamaModel, isWebLlmEnabled, setWebLlmEnabled, LLM_PROVIDER_KEY, OLLAMA_MODEL_KEY, type LLMProvider, type OllamaModel } from '../services/ollamaService';
import { isAdvancedGraphEnabled, setAdvancedGraphEnabled } from '../services/advancedGraph';
import { getNexusLocalApiUrl, setNexusLocalApiUrl, NEXUS_LOCAL_API_URL_KEY, NEXUS_LOCAL_API_URL_DEFAULT } from '../services/nexusLocalApi';
import { checkLmStudioConnection } from '../services/lmStudioService';
import {
  LS_XENOVA_ALLOW_REMOTE,
  LS_XENOVA_LOCAL_MODEL_PATH,
  LS_XENOVA_MODEL_FILE_NAME,
  getEffectiveAllowRemoteModels,
  getEffectiveLocalModelPath,
  getEffectiveModelFileName,
  clearXenovaLocalStorageOverrides,
} from '../services/transformersEnvSetup';
import { resetTransformersNerPipeline } from '../services/transformersNerService';
import { resetTranslationPipeline } from '../services/TranslationService';
import {
  LS_RAG_EMBED_BACKEND,
  LS_RAG_LMSTUDIO_EMBED_MODEL,
  getRagEmbeddingBackend,
  getRagLmStudioEmbedModelId,
  type RagEmbeddingBackend,
} from '../services/ragEmbeddingConfig';
import { setGrokApiKeyInStorage, getGrokApiKeyFromStorage } from '../services/GrokService';
import { setKimiApiKeyInStorage, getKimiApiKeyFromStorage } from '../services/KimiService';
import { setClaudeApiKeyInStorage, getClaudeApiKeyFromStorage } from '../services/ClaudeService';
import CostEstimator from './CostEstimator';
import {
  getNeo4jBridgeUrlSaved,
  resolveNeo4jBridgeUrlForFetch,
  setNeo4jBridgeUrl,
  getNeo4jBridgeApiKey,
  setNeo4jBridgeApiKey,
  neo4jBridgeHealth,
  writeNeo4jHealthSnapshot,
  readNeo4jHealthSnapshot,
  formatNeo4jHealthSnapshotMessage,
  getInitialNeo4jHealthUi,
} from '../services/neo4jBridgeService';

export { getLLMProvider, getOllamaModel, type LLMProvider };
export { NEXUS_LOCAL_API_URL_KEY, NEXUS_LOCAL_API_URL_DEFAULT, getNexusLocalApiUrl, setNexusLocalApiUrl };

export type SystemIssue = { id: string; message: string; at: number };

interface Props {
  onExport: () => void;
  onImport: () => void;
  onClearVault: () => void;
  onSelectKey: () => void;
  hasApiKey: boolean;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  onForceMirrorSync: () => void;
  systemIssues: SystemIssue[];
  onClearSystemIssues: () => void;
  autoGraphEnabled?: boolean;
  setAutoGraphEnabled?: (v: boolean) => void;
  ragEnabled?: boolean;
  setRagEnabled?: (v: boolean) => void;
  maxRagChunks?: number;
  setMaxRagChunks?: (v: number) => void;
  onReEmbedVault?: () => Promise<void>;
  onRagDebugQuery?: (query: string) => Promise<RagRetrieveResult>;
  autoTranslateTagalog?: boolean;
  setAutoTranslateTagalog?: (v: boolean) => void;
  showTranslationProgress?: boolean;
  setShowTranslationProgress?: (v: boolean) => void;
  maxTranslationChunkSize?: number;
  setMaxTranslationChunkSize?: (v: number) => void;
  minimizeApiCalls?: boolean;
  setMinimizeApiCalls?: (v: boolean) => void;
  deepAiScanEnabled?: boolean;
  setDeepAiScanEnabled?: (v: boolean) => void;
  apiCallsSession?: number;
  onResetApiCallsSession?: () => void;
  /** Push full vault (docs, RAG, graph, wikis, …) to Neo4j via local bridge */
  onPushVaultToNeo4j?: () => Promise<{ ok: boolean; error?: string; counts?: Record<string, number> }>;
  autoNeo4jSync?: boolean;
  setAutoNeo4jSync?: (v: boolean) => void;
}

const SettingsView: React.FC<Props> = (props) => {
  const session = useSettingsController(props);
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
    setAutoNeo4jSync,
  } = session;
  return (
    <div className={`h-full overflow-y-auto p-6 md:p-12 relative scrollbar-hide ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      
      <div className="max-w-5xl mx-auto space-y-12 pb-32">
        
        <header className="flex flex-col gap-6">
           <div className="flex items-center gap-6">
              <div className="p-5 bg-indigo-600 rounded-[2.5rem] shadow-2xl text-white"><Settings size={32} /></div>
              <div>
                 <h2 className="text-4xl font-black tracking-tighter">System Control</h2>
                 <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Enterprise Platform Management • Nexus v4.2.8</p>
              </div>
           </div>

           {/* LM Studio API — in header so always visible */}
           <div className={`flex flex-wrap items-end gap-4 p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-violet-950/40 border-violet-500/50' : 'bg-violet-100 border-violet-300'}`}>
              <div className="flex-1 min-w-[200px]">
                 <label className="block text-[10px] font-black uppercase tracking-widest text-violet-600 dark:text-violet-400 mb-2">
                    LM Studio / Local API URL
                 </label>
                 <input
                   type="text"
                   value={localApiUrl}
                   onChange={(e) => setLocalApiUrl(e.target.value)}
                   onBlur={handleLocalApiUrlSave}
                   placeholder={NEXUS_LOCAL_API_URL_DEFAULT}
                   className={`w-full py-2.5 px-3 rounded-lg text-sm font-medium border-2 ${isDarkMode ? 'bg-slate-900 border-slate-600 text-white placeholder:text-slate-500' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'}`}
                   aria-label="LM Studio Local API URL"
                 />
                 <p className="text-[9px] text-slate-500 mt-1">e.g. http://localhost:1234/v1 — Run AI uses this for vision/document extraction. You must load a model in LM Studio (left sidebar) before Run AI.</p>
              </div>
              <div className="w-full flex items-center justify-between gap-4 flex-wrap mt-4 pt-4 border-t border-violet-500/20">
                 <span className="text-[10px] font-black uppercase text-violet-600 dark:text-violet-400">LM Studio status</span>
                 <span className={`text-[10px] font-bold uppercase ${lmStudioStatus === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : lmStudioStatus === 'error' ? 'text-rose-600 dark:text-rose-400' : lmStudioStatus === 'checking' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}`}>
                    {lmStudioStatus === 'idle' && 'Connection: Not checked'}
                    {lmStudioStatus === 'checking' && 'Connection: Checking…'}
                    {lmStudioStatus === 'ok' && 'Connection: Running and working fine'}
                    {lmStudioStatus === 'error' && `Connection: Unable to connect — ${lmStudioError.slice(0, 180)}`}
                 </span>
                 <button type="button" onClick={checkLmStudio} disabled={lmStudioStatus === 'checking'} className="py-2 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-black uppercase disabled:opacity-50">
                    {lmStudioStatus === 'checking' ? 'Checking…' : 'Check connection'}
                 </button>
              </div>
              {lmStudioStatus === 'error' && (
                <p className="text-[9px] text-amber-600 dark:text-amber-400 mt-2">
                  Ensure LM Studio is running, a model is loaded, and &quot;Local Server&quot; is enabled. If the URL is correct, the server may block browser requests (CORS)—use the same machine and port or try in a new tab.
                </p>
              )}
              <button type="button" onClick={handleLocalApiUrlSave} className="py-2.5 px-5 rounded-lg bg-violet-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-violet-500 transition-colors h-[42px]">
                 Save
              </button>
              {localApiUrlSaved && <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400">Saved</span>}
           </div>

           {/* System issues — persistent log so messages don't disappear */}
           <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-rose-950/30 border-rose-500/50' : 'bg-rose-50 border-rose-300'}`}>
             <div className="flex items-center justify-between gap-4 flex-wrap mb-4">
               <h3 className="text-xs font-black uppercase tracking-widest text-rose-600 dark:text-rose-400 flex items-center gap-2">
                 <AlertTriangle size={18} /> System issues {systemIssues.length > 0 ? `(${systemIssues.length})` : ''}
               </h3>
               {systemIssues.length > 0 && (
                 <button
                   type="button"
                   onClick={onClearSystemIssues}
                   className="py-2 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold uppercase"
                 >
                   Clear all
                 </button>
               )}
             </div>
             {systemIssues.length > 0 ? (
               <>
                 <ul className="space-y-3 max-h-[280px] overflow-y-auto scrollbar-hide">
                   {systemIssues.map((issue) => (
                     <li
                       key={issue.id}
                       className={`flex flex-col gap-1 p-3 rounded-xl border text-left ${isDarkMode ? 'bg-slate-900/80 border-slate-700' : 'bg-white border-rose-200'}`}
                     >
                       <p className={`text-sm font-medium ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                         {issue.message}
                       </p>
                       <time className="text-[10px] text-slate-500 font-mono">
                         {new Date(issue.at).toLocaleString()}
                       </time>
                     </li>
                   ))}
                 </ul>
                 <p className="text-[9px] text-slate-500 mt-3">Issues from Run AI, OCR, and NLP are listed here until you clear them. Check API key, Ollama, or LM Studio above to fix failures.</p>
               </>
             ) : (
               <p className={`text-sm ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>No issues recorded. Failures from Run AI, OCR, or NLP will appear here so you can track and fix them.</p>
             )}
           </section>

           {/* Canvas & knowledge graph */}
           {setAutoGraphEnabled && (
             <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
               <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-2 mb-3">
                 <Layers size={18} /> Canvas &amp; knowledge graph
               </h3>
               <label className="flex items-center gap-3 cursor-pointer">
                 <input
                   type="checkbox"
                   checked={autoGraphEnabled}
                   onChange={(e) => setAutoGraphEnabled(e.target.checked)}
                   className="w-5 h-5 rounded border-2 border-indigo-500 text-indigo-600 focus:ring-indigo-500"
                 />
                 <span className={`text-sm font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>Enable auto graph building</span>
               </label>
               <p className="text-[10px] text-slate-500 mt-2">When on, Process and Run AI will update the knowledge graph (Canvas → Evidence Board) with entities and relations.</p>
             </section>
           )}

           <AdvancedGraphSection session={session} />

           <MinimizeApiSection session={session} />

           <TagalogSection session={session} />

           <XenovaModelsSection session={session} />

           <RagSettingsSection session={session} />
        </header>

        {/* What the app does */}
        <section className={`p-8 rounded-[3rem] border ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-3 mb-4">
            <Info size={18} /> What this app does
          </h3>
          <p className={`text-sm font-medium leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
            {APP_DESCRIPTION}
          </p>
        </section>

        {/* Features list */}
        <section className={`p-8 rounded-[3rem] border ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-3 mb-6">
            <ListChecks size={18} /> Features
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {FEATURES.map((f, i) => (
              <div key={i} className={`flex items-start gap-3 p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100'}`}>
                <div className="flex-shrink-0 p-2 rounded-xl bg-indigo-500/10 text-indigo-500">{f.icon}</div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-indigo-400 mb-0.5">{f.title}</p>
                  <p className={`text-[10px] font-medium leading-snug ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
           
           {/* API SECURITY NODE */}
           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-8">
                 <div className="flex items-center gap-3">
                    <Key size={20} className="text-indigo-500" />
                    <h3 className="text-xs font-black uppercase tracking-widest">Neural Key Auth</h3>
                 </div>
                 <div className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase ${hasApiKey ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500 animate-pulse'}`}>
                   {hasApiKey ? 'AUTHORIZED' : 'MISSING KEY'}
                 </div>
              </div>
              <div className="space-y-4">
                 <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest leading-relaxed">
                   Manage your Google Gemini API credentials here. This is required for Deep Scans, Voice Interrogation, and Intelligence synthesis.
                 </p>
                 <button onClick={onSelectKey} className={`w-full py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl flex items-center justify-center gap-2 transition-all ${
                   hasApiKey 
                     ? 'bg-white border border-slate-200 dark:bg-slate-800 dark:border-slate-700 text-indigo-500 hover:bg-indigo-50' 
                     : 'bg-indigo-600 text-white hover:bg-indigo-500 shadow-indigo-900/40'
                 }`}>
                    <Key size={14} /> {hasApiKey ? 'Update API Credentials' : 'Configure Neural Link'}
                 </button>
              </div>
           </section>

           <LlmProviderSection session={session} />

           <VaultIntegritySection session={session} />
        </div>

        {/* DATA RESILIENCE REPORT */}
        <section className={`p-10 rounded-[4rem] border relative overflow-hidden ${isDarkMode ? 'bg-indigo-900/10 border-indigo-500/20' : 'bg-indigo-50 border-indigo-200'}`}>
           <div className="absolute top-0 right-0 p-12 opacity-5 text-indigo-500">
              <Server size={180} />
           </div>
           <div className="relative z-10 space-y-8">
              <div className="flex items-center justify-between">
                 <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-3">
                    <ShieldCheck size={18} /> Dual-Layer Persistence Engine
                 </h3>
                 <span className="text-[8px] font-black text-indigo-400 uppercase tracking-widest bg-indigo-500/10 px-3 py-1 rounded-lg">High Resilience Active</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                 <div className="space-y-4">
                    <div className="flex items-center justify-between px-2">
                       <span className="text-[9px] font-black uppercase text-slate-500">Primary Vault (IndexedDB)</span>
                       <div className={`flex items-center gap-2 ${persistenceHealth?.primary ? 'text-emerald-500' : 'text-rose-500'}`}>
                          <div className={`w-2 h-2 rounded-full ${persistenceHealth?.primary ? 'bg-emerald-500' : 'bg-rose-500'} animate-pulse`}></div>
                          <span className="text-[9px] font-black uppercase">{persistenceHealth?.primary ? 'Optimal' : 'Offline'}</span>
                       </div>
                    </div>
                    <div className="flex items-center justify-between px-2">
                       <span className="text-[9px] font-black uppercase text-slate-500">Mirror Layer (LocalStorage)</span>
                       <div className={`flex items-center gap-2 ${persistenceHealth?.mirror ? 'text-emerald-500' : 'text-amber-500'}`}>
                          <div className={`w-2 h-2 rounded-full ${persistenceHealth?.mirror ? 'bg-emerald-500' : 'bg-amber-500'}`}></div>
                          <span className="text-[9px] font-black uppercase">{persistenceHealth?.mirror ? 'Synced' : 'Waiting...'}</span>
                       </div>
                    </div>
                 </div>

                 <div className="flex flex-col justify-center">
                    <p className="text-[10px] font-medium text-slate-500 italic mb-4">
                       "Nexus mirrors Case Logic, Canvas, Wikis, and Bounties to a secondary browser storage layer to prevent data wipes during application updates."
                    </p>
                    <button onClick={onForceMirrorSync} className="py-3 bg-indigo-600 text-white rounded-2xl text-[9px] font-black uppercase tracking-widest shadow-xl shadow-indigo-900/40 flex items-center justify-center gap-2">
                       <RefreshCw size={12} /> Force Mirror Recovery
                    </button>
                 </div>
              </div>
           </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center gap-3 mb-8">
                 <Database size={20} className="text-indigo-500" />
                 <h3 className="text-xs font-black uppercase tracking-widest">Registry Data</h3>
              </div>
              <div className="grid grid-cols-1 gap-3">
                 <button onClick={onImport} className="p-5 rounded-2xl border border-indigo-500/10 bg-indigo-500/5 hover:bg-indigo-500/10 transition-all flex items-center justify-center gap-3">
                    <Upload size={18} className="text-indigo-500" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Restore Node</span>
                 </button>
                 <button onClick={onClearVault} className="p-5 rounded-2xl border border-rose-500/10 bg-rose-500/5 hover:bg-rose-500/10 transition-all flex items-center justify-center gap-3">
                    <Trash2 size={18} className="text-rose-500" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-rose-500">Atomic Wipe</span>
                 </button>
              </div>
           </section>

           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-8">
                 <div className="flex items-center gap-3">
                    <History size={20} className="text-amber-500" />
                    <h3 className="text-xs font-black uppercase tracking-widest">Version Tracking Ledger</h3>
                 </div>
                 <Activity size={16} className="text-slate-400" />
              </div>
              <div className="space-y-4">
                 {VERSION_LOG.map((v, i) => (
                   <div key={i} className="flex items-center justify-between py-3 border-b dark:border-slate-800 last:border-0">
                      <div className="flex items-center gap-6">
                         <span className="text-[10px] font-mono font-black text-indigo-500 w-16">{v.v}</span>
                         <span className={`text-[10px] font-bold ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>{v.log}</span>
                      </div>
                      <span className="text-[8px] font-black text-slate-500 uppercase">{v.date}</span>
                   </div>
                 ))}
              </div>
           </section>
        </div>

        {/* Cheat script sheet — mirrors CHEATSHEET.md in project */}
        <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="flex items-center gap-3 mb-6">
            <Terminal size={20} className="text-amber-500" />
            <h3 className="text-xs font-black uppercase tracking-widest">Cheat script sheet</h3>
            <FileText size={16} className="text-slate-400" />
          </div>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-4 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Quick reference for dev server, kill port, build, and local AI. Source: <code className="bg-black/10 dark:bg-white/10 px-1.5 py-0.5 rounded">CHEATSHEET.md</code> in the app folder.
          </p>
          <div className={`mb-4 p-4 rounded-2xl border ${isDarkMode ? 'bg-indigo-950/30 border-indigo-500/30' : 'bg-indigo-50 border-indigo-200'}`}>
            <span className="text-[9px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 block mb-1">Mounted instance address</span>
            <a href={typeof window !== 'undefined' ? window.location.origin : ''} target="_blank" rel="noopener noreferrer" className="text-sm font-mono font-bold text-indigo-700 dark:text-indigo-300 hover:underline break-all">
              {typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}
            </a>
            <p className="text-[9px] text-slate-500 mt-1">Bookmark this URL to keep the same vault.</p>
          </div>
          <div className={`rounded-2xl border overflow-hidden ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
            <pre className={`p-6 text-[11px] font-mono leading-relaxed overflow-x-auto overflow-y-auto max-h-[420px] whitespace-pre-wrap break-words ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
              {CHEATSHEET_RAW}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
};

export default SettingsView;

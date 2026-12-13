
import React, { useEffect, useState } from 'react';
import { useSettingsController } from '../hooks/useSettingsController';
import { AdvancedGraphSection } from './settings/AdvancedGraphSection';
import { LlmProviderSection } from './settings/LlmProviderSection';
import { VaultIntegritySection } from './settings/VaultIntegritySection';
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

           {/* Minimize API calls */}
           <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-2 mb-3">
               <Shield size={18} /> Minimize API calls
             </h3>
             <p className="text-[10px] text-slate-500 mb-4">When on, prefer local tools (NER, RAG, graph) and cache; use Gemini only when needed. Reduces online LLM calls. Stored in localStorage (nexus_minimize_api).</p>
             {setMinimizeApiCalls && (
               <label className="flex items-center gap-3 cursor-pointer mb-4">
                 <input
                   type="checkbox"
                   checked={minimizeApiCalls ?? true}
                   onChange={(e) => setMinimizeApiCalls(e.target.checked)}
                   className="w-5 h-5 rounded border-2 border-indigo-500 text-indigo-600 focus:ring-indigo-500"
                 />
                 <span className={`text-sm font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>Minimize API calls (prefer local)</span>
               </label>
             )}
             <div className="flex items-center gap-4 mb-4">
               <span className={`text-sm font-mono ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>API calls this session: <strong>{apiCallsSession ?? 0}</strong></span>
               {onResetApiCallsSession && (
                 <button type="button" onClick={onResetApiCallsSession} className="py-1.5 px-3 rounded-lg bg-slate-600 hover:bg-slate-500 text-white text-[10px] font-bold uppercase">Reset</button>
               )}
             </div>
             {setDeepAiScanEnabled && (
               <label className="flex items-center gap-3 cursor-pointer">
                 <input
                   type="checkbox"
                   checked={deepAiScanEnabled ?? false}
                   onChange={(e) => setDeepAiScanEnabled(e.target.checked)}
                   className="w-5 h-5 rounded border-2 border-indigo-500 text-indigo-600 focus:ring-indigo-500"
                 />
                 <span className={`text-sm font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>Deep AI Scan</span>
               </label>
             )}
             <p className="text-[9px] text-slate-500 mt-2">When &quot;Minimize API calls&quot; is on: allow Run AI after Process only if Deep AI Scan is checked. Otherwise Process uses local NER only.</p>
            <CostEstimator provider={llmProvider} minimizeApiCalls={minimizeApiCalls ?? true} ragEnabled={ragEnabled ?? true} />
            </section>

           {/* Tagalog translation */}
           <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-2 mb-3">
               <Languages size={18} /> Tagalog translation
             </h3>
             <p className="text-[10px] text-slate-500 mb-4">Offline Tagalog → English (NLLB) before Process/NER. When on, Deep Scan detects Tagalog-heavy docs and translates before entity extraction. Use &quot;Translate this doc&quot; in Reader if the model is too slow.</p>
             {setAutoTranslateTagalog && (
               <label className="flex items-center gap-3 cursor-pointer mb-4">
                 <input
                   type="checkbox"
                   checked={autoTranslateTagalog ?? false}
                   onChange={(e) => setAutoTranslateTagalog(e.target.checked)}
                   className="w-5 h-5 rounded border-2 border-indigo-500 text-indigo-600 focus:ring-indigo-500"
                 />
                 <span className={`text-sm font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>Auto-translate Tagalog docs before processing</span>
               </label>
             )}
             {setShowTranslationProgress && (
               <label className="flex items-center gap-3 cursor-pointer mb-4">
                 <input
                   type="checkbox"
                   checked={showTranslationProgress ?? true}
                   onChange={(e) => setShowTranslationProgress(e.target.checked)}
                   className="w-5 h-5 rounded border-2 border-indigo-500 text-indigo-600 focus:ring-indigo-500"
                 />
                 <span className={`text-sm font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>Show translation progress</span>
               </label>
             )}
             {setMaxTranslationChunkSize && (
               <div>
                 <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Max chunk size for translation (chars)</label>
                 <div className="flex items-center gap-3">
                   <input
                     type="range"
                     min={1000}
                     max={5000}
                     step={250}
                     value={maxTranslationChunkSize ?? 2500}
                     onChange={(e) => setMaxTranslationChunkSize(Number(e.target.value))}
                     className="flex-1 h-2 rounded-lg appearance-none bg-slate-300 dark:bg-slate-600"
                   />
                   <span className="text-sm font-mono w-12">{maxTranslationChunkSize ?? 2500}</span>
                 </div>
                 <p className="text-[9px] text-slate-500 mt-1">Smaller = less memory, more chunks. First run downloads NLLB (~600M distilled).</p>
               </div>
             )}
             </section>

           {/* Offline Xenova / Transformers.js */}
           <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 flex items-center gap-2 mb-3">
               <HardDrive size={18} /> Offline Xenova models
             </h3>
             <p className="text-[10px] text-slate-500 mb-3">
               Controls <strong className="font-bold">RAG embeddings</strong>, <strong className="font-bold">offline NER</strong> (Process), and <strong className="font-bold">Tagalog → English</strong>. Turn on local-only to use files under <code className="text-[9px]">/models/</code> (dev: Vite serves <code className="text-[9px]">~/Downloads/xenova</code> by default). Build-time <code className="text-[9px]">.env</code> still applies if you don’t use the toggles below.
             </p>
             <label className="flex items-center gap-3 cursor-pointer mb-4">
               <input
                 type="checkbox"
                 checked={xenovaLocalOnly}
                 onChange={(e) => {
                   const on = e.target.checked;
                   setXenovaLocalOnly(on);
                   try {
                     localStorage.setItem(LS_XENOVA_ALLOW_REMOTE, on ? 'false' : 'true');
                   } catch { /* ignore */ }
                   flushXenovaPipelines();
                   setXenovaSettingsHint('Saved. Cached Xenova pipelines cleared — next RAG, Process (NER), or translation will reload models.');
                   window.setTimeout(() => setXenovaSettingsHint(null), 6000);
                 }}
                 className="w-5 h-5 rounded border-2 border-amber-500 text-amber-600 focus:ring-amber-500"
               />
               <span className={`text-sm font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                 Local / offline models only (no Hugging Face download)
               </span>
             </label>
             <div className="space-y-2 mb-3">
               <label className="block text-[10px] font-bold uppercase text-slate-500">Model base URL path</label>
               <div className="flex flex-wrap gap-2 items-center">
                 <input
                   type="text"
                   value={xenovaModelBaseUrl}
                   onChange={(e) => setXenovaModelBaseUrl(e.target.value)}
                   placeholder="/models"
                   className={`flex-1 min-w-[12rem] py-2 px-3 rounded-lg text-sm border font-mono ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-300'}`}
                 />
                 <input
                   type="text"
                   value={xenovaOnnxFile}
                   onChange={(e) => setXenovaOnnxFile(e.target.value)}
                   placeholder="onnx/model_quantized.onnx (optional)"
                   className={`flex-1 min-w-[12rem] py-2 px-3 rounded-lg text-sm border font-mono ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-300'}`}
                 />
                 <button
                   type="button"
                   onClick={() => {
                     const base = xenovaModelBaseUrl.trim();
                     try {
                       if (base) localStorage.setItem(LS_XENOVA_LOCAL_MODEL_PATH, base.endsWith('/') ? base : `${base}/`);
                       else localStorage.removeItem(LS_XENOVA_LOCAL_MODEL_PATH);
                       const onnx = xenovaOnnxFile.trim();
                       if (onnx) localStorage.setItem(LS_XENOVA_MODEL_FILE_NAME, onnx);
                       else localStorage.removeItem(LS_XENOVA_MODEL_FILE_NAME);
                     } catch { /* ignore */ }
                     flushXenovaPipelines();
                     setXenovaSettingsHint('Path settings saved. Cached pipelines cleared.');
                     window.setTimeout(() => setXenovaSettingsHint(null), 5000);
                   }}
                   className="py-2 px-4 rounded-lg bg-amber-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-amber-500"
                 >
                   Apply paths
                 </button>
               </div>
               <p className="text-[9px] text-slate-500">Leave ONNX blank to use the default file name from the model repo. Empty “base path” clears your override (uses .env or <code className="text-[9px]">/models/</code>).</p>
             </div>
             <div className="flex flex-wrap gap-2 items-center">
               <button
                 type="button"
                 onClick={() => {
                   clearXenovaLocalStorageOverrides();
                   const allowRemote = import.meta.env.VITE_TRANSFORMERS_ALLOW_REMOTE !== 'false';
                   setXenovaLocalOnly(!allowRemote);
                   const envPath = ((import.meta.env.VITE_TRANSFORMERS_LOCAL_MODEL_PATH as string | undefined) || '/models').replace(/\/+$/, '');
                   setXenovaModelBaseUrl(envPath);
                   setXenovaOnnxFile((import.meta.env.VITE_TRANSFORMERS_MODEL_FILE_NAME as string | undefined) || '');
                   flushXenovaPipelines();
                   setXenovaSettingsHint('Cleared app overrides — using build (.env) defaults until you change settings again.');
                   window.setTimeout(() => setXenovaSettingsHint(null), 6000);
                 }}
                 className={`py-2 px-3 rounded-lg text-[10px] font-black uppercase border ${isDarkMode ? 'border-slate-600 text-slate-400 hover:bg-slate-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
               >
                 Reset to build defaults
               </button>
             </div>
             {xenovaSettingsHint && (
               <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 mt-3">{xenovaSettingsHint}</p>
             )}
           </section>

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

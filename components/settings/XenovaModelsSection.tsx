import React from 'react';
import {
  Shield, Languages, HardDrive, BookMarked, Activity, Bug, Zap,
} from 'lucide-react';
import CostEstimator from '../CostEstimator';
import {
  probeRagXenovaEmbedder,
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

export function XenovaModelsSection({ session }: { session: SettingsController }) {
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
    </>
  );
}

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

export function TagalogSection({ session }: { session: SettingsController }) {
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
    </>
  );
}

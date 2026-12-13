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

export function MinimizeApiSection({ session }: { session: SettingsController }) {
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
    </>
  );
}

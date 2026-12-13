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
import { setGrokApiKeyInStorage } from '../../services/GrokService';
import { setKimiApiKeyInStorage } from '../../services/KimiService';
import { setClaudeApiKeyInStorage } from '../../services/ClaudeService';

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
               The graph is stored in this vault. In-browser WebLLM stays off until you turn it on. <code className="font-mono">kg_extractor/</code> is an optional Python side tool that can write JSON for the Graph library; it is not required.
             </p>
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

           <section className={`p-6 rounded-2xl border-2 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 flex items-center gap-2 mb-3">
               <Network size={18} /> Local graph store
             </h3>
             <p className="text-[10px] text-slate-500 leading-relaxed">
               People, organizations, co-occurrence links, and typed links are stored in this vault. Graph library → Vault → Load vault graph reads them on this machine. No Neo4j server or bridge is required.
             </p>
           </section>
    </>
  );
}

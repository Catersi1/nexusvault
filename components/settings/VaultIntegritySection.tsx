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

export function VaultIntegritySection({ session }: { session: SettingsController }) {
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
    <>
           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-8">
                 <div className="flex items-center gap-3">
                    <HeartPulse size={20} className="text-emerald-500" />
                    <h3 className="text-xs font-black uppercase tracking-widest">Vault Integrity</h3>
                 </div>
                 <div className="px-3 py-1 bg-emerald-500/10 text-emerald-500 rounded-lg text-[8px] font-black">SYNCED</div>
              </div>
              <div className="space-y-4">
                 <p className="text-[10px] text-amber-600 dark:text-amber-400 font-bold bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
                    Keep your data: Your library is stored in this browser for this exact URL. Always use the same address (e.g. <code className="bg-black/10 px-1 rounded">http://localhost:3000</code>). If you open a different port, you’ll see a new empty vault. Bookmark your app URL.
                 </p>
                 <div className={`p-4 rounded-2xl border bg-emerald-500/5 border-emerald-500/20 flex items-center justify-between`}>
                    <div className="flex items-center gap-3">
                       <ShieldCheck className="text-emerald-500" size={16} />
                       <span className="text-[10px] font-black uppercase">Storage Resiliency</span>
                    </div>
                    <span className="text-[8px] font-black text-emerald-500 uppercase">Optimal</span>
                 </div>
                 <label className={`flex items-center justify-between gap-4 p-4 rounded-2xl border cursor-pointer ${isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                    <span className="text-[10px] font-black uppercase">Warn when another tab is open</span>
                    <input
                      type="checkbox"
                      checked={warnOtherTab}
                      onChange={(e) => {
                        const v = e.target.checked;
                        setWarnOtherTab(v);
                        localStorage.setItem('nexus_warn_other_tab', v ? 'true' : 'false');
                      }}
                      className="rounded border-slate-400 text-indigo-600"
                    />
                 </label>
                 <p className="text-[9px] text-slate-500">When on, a banner appears if you open the app in a second tab at this address (helps avoid LM Studio and vault issues).</p>
                 <button onClick={onExport} className="w-full py-4 bg-indigo-600 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl shadow-indigo-900/40 flex items-center justify-center gap-2">
                    <Download size={14} /> Create Recovery Node
                 </button>
              </div>
           </section>
    </>
  );
}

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

export function LlmProviderSection({ session }: { session: SettingsController }) {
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
           {/* AI / LLM: cloud vs local */}
           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-6">
                 <div className="flex items-center gap-3">
                    <Zap size={20} className="text-amber-500" />
                    <h3 className="text-xs font-black uppercase tracking-widest">AI / LLM Provider</h3>
                 </div>

        {openProviderGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
            <div className={`w-full max-w-md mx-4 rounded-2xl p-6 border ${isDarkMode ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
              <div className="flex items-center justify-between mb-4">
                <h4 className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                  <InfoIcon size={16} className="text-indigo-500" />
                  {openProviderGuide === 'grok' && 'Grok setup instructions'}
                  {openProviderGuide === 'kimi' && 'Kimi setup instructions'}
                  {openProviderGuide === 'claude' && 'Claude setup instructions'}
                </h4>
                <button
                  type="button"
                  onClick={() => setOpenProviderGuide(null)}
                  className="text-xs font-bold uppercase text-slate-500 hover:text-slate-300"
                >
                  Close
                </button>
              </div>
              <div className="space-y-3 text-[11px] leading-relaxed">
                {openProviderGuide === 'grok' && (
                  <>
                    <p>1. Go to <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">api.x.ai</code>.</p>
                    <p>2. Sign up or log in with your X account.</p>
                    <p>3. Generate an API key from the dashboard.</p>
                    <p>4. Paste the key into the Grok API key field above.</p>
                    <p>Endpoint: <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">https://api.x.ai/v1</code></p>
                    <p>Models: <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">grok-beta</code> (text), <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">mixtral-8x7b</code> (alt).</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Note: Free tier is limited. Heavy use (large cases, many runs) will consume paid quota.</p>
                  </>
                )}
                {openProviderGuide === 'kimi' && (
                  <>
                    <p>1. Visit <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">moonshot.ai/developers</code>.</p>
                    <p>2. Create a developer account.</p>
                    <p>3. Get your API key from the dashboard.</p>
                    <p>4. Paste the key into the Kimi API key field above.</p>
                    <p>Endpoint: <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">https://api.moonshot.cn/v1</code></p>
                    <p>Models: <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">kimi</code> (multilingual).</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Note: Very strong for Chinese / Tagalog. Always check latest token rates on the Moonshot pricing page.</p>
                  </>
                )}
                {openProviderGuide === 'claude' && (
                  <>
                    <p>1. Go to <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">anthropic.com/api</code>.</p>
                    <p>2. Sign up for API access (or log in).</p>
                    <p>3. Generate an API key from the console.</p>
                    <p>4. Paste the key into the Claude API key field above.</p>
                    <p>Endpoint: <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">https://api.anthropic.com/v1</code></p>
                    <p>Models: <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">claude-3-haiku</code> (fast), <code className="px-1 rounded bg-slate-100 dark:bg-slate-900">claude-3-sonnet</code> (balanced).</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Note: Claude emphasizes safety and instruction-following. For best results, keep prompts explicit and use the docs for prompt-engineering patterns.</p>
                  </>
                )}
              </div>
              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setOpenProviderGuide(null)}
                  className="py-2 px-4 rounded-xl bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-500"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        )}
              </div>
              <div className="space-y-4">
                 <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest leading-relaxed">
                   New installs use Ollama. Gemini stays optional. Grok, Kimi, Claude, and LM Studio still work through the same Run AI path. OCR uses the bundled PDF.js build.
                 </p>
                 <div className="flex flex-wrap gap-4">
                    <label className={`flex-1 min-w-[120px] p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'ollama' ? 'border-emerald-500 bg-emerald-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'ollama'} onChange={() => handleLLMProviderChange('ollama')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">Ollama (local)</span>
                       <p className="text-[9px] text-slate-500 mt-1">Default for new installs. Offline after the model is pulled.</p>
                    </label>
                    <label className={`flex-1 min-w-[120px] p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'gemini' ? 'border-indigo-500 bg-indigo-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'gemini'} onChange={() => handleLLMProviderChange('gemini')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">Gemini (cloud)</span>
                       <p className="text-[9px] text-slate-500 mt-1">Requires GEMINI_API_KEY (.env)</p>
                    </label>
                    <label className={`flex-1 min-w-[120px] p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'grok' ? 'border-amber-500 bg-amber-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'grok'} onChange={() => handleLLMProviderChange('grok')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">Grok (xAI)</span>
                       <p className="text-[9px] text-slate-500 mt-1">Cloud, X-linked account</p>
                    </label>
                    <label className={`flex-1 min-w-[120px] p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'kimi' ? 'border-emerald-500 bg-emerald-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'kimi'} onChange={() => handleLLMProviderChange('kimi')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">Kimi (Moonshot)</span>
                       <p className="text-[9px] text-slate-500 mt-1">Multilingual, CN-focused</p>
                    </label>
                    <label className={`flex-1 min-w-[120px] p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'claude' ? 'border-sky-500 bg-sky-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'claude'} onChange={() => handleLLMProviderChange('claude')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">Claude (Anthropic)</span>
                       <p className="text-[9px] text-slate-500 mt-1">Safety-first, reasoning</p>
                    </label>
                    <label className={`flex-1 min-w-[120px] p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'lmstudio' ? 'border-violet-500 bg-violet-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'lmstudio'} onChange={() => handleLLMProviderChange('lmstudio')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">LM Studio (vision)</span>
                       <p className="text-[9px] text-slate-500 mt-1">Uses Local API URL above</p>
                    </label>
                    {webLlmOn && (
                    <label className={`flex-1 min-w-[120px] p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'webllm' ? 'border-violet-500 bg-violet-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'webllm'} onChange={() => handleLLMProviderChange('webllm')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">WebLLM (in browser)</span>
                       <p className="text-[9px] text-slate-500 mt-1">Flagged. Needs WebGPU.</p>
                    </label>
                    )}
                 </div>
                 {(llmProvider === 'grok' || llmProvider === 'kimi' || llmProvider === 'claude') && (
                   <div className={`mt-4 p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-950/50 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                     <div className="flex items-start justify-between gap-4 flex-wrap">
                       <div className="flex-1 min-w-[180px]">
                         <label className="block text-[9px] font-black uppercase tracking-widest text-slate-500 mb-1">
                           {llmProvider === 'grok' && 'Grok API key'}
                           {llmProvider === 'kimi' && 'Kimi API key'}
                           {llmProvider === 'claude' && 'Claude API key'}
                         </label>
                         <input
                           type="password"
                           value={llmProvider === 'grok' ? grokApiKey : llmProvider === 'kimi' ? kimiApiKey : claudeApiKey}
                           onChange={(e) => {
                             const v = e.target.value;
                             if (llmProvider === 'grok') {
                               setGrokApiKey(v);
                               setGrokApiKeyInStorage(v);
                             } else if (llmProvider === 'kimi') {
                               setKimiApiKey(v);
                               setKimiApiKeyInStorage(v);
                             } else {
                               setClaudeApiKey(v);
                               setClaudeApiKeyInStorage(v);
                             }
                           }}
                           placeholder="Paste provider API key…"
                           className={`w-full py-2 px-3 rounded-xl text-[10px] font-mono border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'}`}
                         />
                         <p className="text-[8px] text-slate-500 mt-1">
                           Stored only in this browser (localStorage). Used for Run AI, Synthesize, and Wiki generation.
                         </p>
                       </div>
                       <button
                         type="button"
                         onClick={() => setOpenProviderGuide(llmProvider as 'grok' | 'kimi' | 'claude')}
                         className="flex items-center gap-2 py-2 px-4 rounded-xl bg-slate-900 text-white text-[9px] font-black uppercase tracking-widest hover:bg-slate-800"
                       >
                         <InfoIcon size={12} /> Setup instructions
                       </button>
                     </div>
                   </div>
                 )}
                 {llmProvider === 'ollama' && (
                   <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-950/50 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                      <div className="flex items-center justify-between mb-2">
                         <span className="text-[9px] font-black uppercase text-slate-500">Ollama status</span>
                         <button type="button" onClick={checkOllama} disabled={ollamaStatus === 'checking'} className="text-[9px] font-black uppercase text-indigo-500 hover:underline">
                            {ollamaStatus === 'checking' ? 'Checking…' : 'Check Ollama'}
                         </button>
                      </div>
                      {ollamaStatus === 'ok' && (
                        <>
                          <label className="text-[9px] font-black uppercase text-slate-500 block mb-1">Model</label>
                          <select value={ollamaModel} onChange={(e) => handleOllamaModelChange(e.target.value)} className={`w-full py-2 px-3 rounded-xl text-[10px] font-bold border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
                             {ollamaModels.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
                          </select>
                          <p className="text-[8px] text-emerald-500 mt-2">Ollama is running. Install from ollama.com and run <code className="bg-black/20 px-1 rounded">ollama pull &lt;model&gt;</code> if needed.</p>
                        </>
                      )}
                      {ollamaStatus === 'error' && (
                        <p className="text-[9px] text-amber-500">Ollama not reachable. Start it with <code className="bg-black/20 px-1 rounded">ollama serve</code> and pull a model (e.g. llama3.2).</p>
                      )}
                   </div>
                 )}
              </div>
           </section>
    </>
  );
}

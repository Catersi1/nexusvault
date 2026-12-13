import { useEffect, useState } from 'react';
import {
  Database, Cpu, ShieldCheck, ListChecks, Activity, CheckCircle2, Zap, Globe, Mic, Search, Network, Layers, History,
} from 'lucide-react';
import type { RagRetrieveResult, RagXenovaConnectionSnapshot } from '../services/RagService';
import {
  getRagXenovaConnectionSnapshot,
  probeRagXenovaEmbedder,
  resetRagEmbedder,
} from '../services/RagService';
import { resetApiCallsSession } from '../utils/llmCacheUtils';
import { VaultService } from '../services/vaultService';
import { ollamaAvailable, ollamaListModels, getLLMProvider, getOllamaModel, isWebLlmEnabled, setWebLlmEnabled, LLM_PROVIDER_KEY, OLLAMA_MODEL_KEY, type LLMProvider, type OllamaModel } from '../services/ollamaService';
import { isAdvancedGraphEnabled, setAdvancedGraphEnabled } from '../services/advancedGraph';
import { getNexusLocalApiUrl, setNexusLocalApiUrl, NEXUS_LOCAL_API_URL_DEFAULT } from '../services/nexusLocalApi';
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

export type SystemIssue = { id: string; message: string; at: number };

export interface SettingsProps {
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

export function useSettingsController(input: SettingsProps) {
  const {
    onExport, onImport, onClearVault, onSelectKey, hasApiKey, isDarkMode, toggleDarkMode, onForceMirrorSync,
    systemIssues, onClearSystemIssues, autoGraphEnabled = true, setAutoGraphEnabled,
    ragEnabled = true, setRagEnabled, maxRagChunks = 8, setMaxRagChunks,
    onReEmbedVault, onRagDebugQuery,
    autoTranslateTagalog = false, setAutoTranslateTagalog, showTranslationProgress = true, setShowTranslationProgress,
    maxTranslationChunkSize = 2500, setMaxTranslationChunkSize,
    minimizeApiCalls = true, setMinimizeApiCalls, deepAiScanEnabled = false, setDeepAiScanEnabled,
    apiCallsSession = 0, onResetApiCallsSession, onPushVaultToNeo4j,
    autoNeo4jSync = false, setAutoNeo4jSync
  } = input;
  const [persistenceHealth, setPersistenceHealth] = useState<any>(null);
  const [ragEmbedding, setRagEmbedding] = useState(false);
  const [ragDebugQuery, setRagDebugQuery] = useState('');
  const [ragDebugResult, setRagDebugResult] = useState<RagRetrieveResult | null>(null);
  const [ragDebugLoading, setRagDebugLoading] = useState(false);
  const [neo4jBridgeUrl, setNeo4jBridgeUrlState] = useState(() => getNeo4jBridgeUrlSaved());
  const [neo4jBridgeApiKey, setNeo4jBridgeApiKeyState] = useState(() => getNeo4jBridgeApiKey());
  const [neo4jBridgeSaved, setNeo4jBridgeSaved] = useState(false);
  const [neo4jHealthStatus, setNeo4jHealthStatus] = useState<'idle' | 'checking' | 'ok' | 'error'>(() => {
    const init = getInitialNeo4jHealthUi();
    return init.status === 'idle' ? 'idle' : init.status;
  });
  const [neo4jHealthMsg, setNeo4jHealthMsg] = useState(() => getInitialNeo4jHealthUi().msg);
  const [neo4jVaultSyncing, setNeo4jVaultSyncing] = useState(false);
  const [neo4jVaultSyncMsg, setNeo4jVaultSyncMsg] = useState<string | null>(null);
  const [llmProvider, setLlmProvider] = useState<LLMProvider>(() => getLLMProvider());
  const [ollamaModel, setOllamaModel] = useState<string>(() => getOllamaModel());
  const [ollamaModels, setOllamaModels] = useState<OllamaModel[]>([]);
  const [ollamaStatus, setOllamaStatus] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle');
  const [localApiUrl, setLocalApiUrl] = useState<string>(() => getNexusLocalApiUrl());
  const [localApiUrlSaved, setLocalApiUrlSaved] = useState(false);
  const [lmStudioStatus, setLmStudioStatus] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle');
  const [lmStudioError, setLmStudioError] = useState<string>('');
  const [warnOtherTab, setWarnOtherTab] = useState<boolean>(() => localStorage.getItem('nexus_warn_other_tab') !== 'false');
  const [advancedGraph, setAdvancedGraph] = useState(() => isAdvancedGraphEnabled() || !!autoNeo4jSync);
  const [webLlmOn, setWebLlmOn] = useState(() => isWebLlmEnabled());
  const [grokApiKey, setGrokApiKey] = useState<string>(() => getGrokApiKeyFromStorage() || '');
  const [kimiApiKey, setKimiApiKey] = useState<string>(() => getKimiApiKeyFromStorage() || '');
  const [claudeApiKey, setClaudeApiKey] = useState<string>(() => getClaudeApiKeyFromStorage() || '');
  const [openProviderGuide, setOpenProviderGuide] = useState<'grok' | 'kimi' | 'claude' | null>(null);

  const [xenovaLocalOnly, setXenovaLocalOnly] = useState(() => !getEffectiveAllowRemoteModels());
  const [xenovaModelBaseUrl, setXenovaModelBaseUrl] = useState(() => {
    try {
      const ls = localStorage.getItem(LS_XENOVA_LOCAL_MODEL_PATH)?.trim();
      if (ls) return ls.replace(/\/+$/, '');
    } catch { /* ignore */ }
    return getEffectiveLocalModelPath().replace(/\/+$/, '') || '/models';
  });
  const [xenovaOnnxFile, setXenovaOnnxFile] = useState(() => getEffectiveModelFileName() || '');
  const [xenovaSettingsHint, setXenovaSettingsHint] = useState<string | null>(null);

  const [ragXenovaSnap, setRagXenovaSnap] = useState<RagXenovaConnectionSnapshot>(() => getRagXenovaConnectionSnapshot());
  const [ragIndexedChunks, setRagIndexedChunks] = useState<number | null>(null);
  const [ragProbeLoading, setRagProbeLoading] = useState(false);
  const [ragProbeMessage, setRagProbeMessage] = useState<string | null>(null);
  const [ragEmbedBackend, setRagEmbedBackend] = useState<RagEmbeddingBackend>(() => getRagEmbeddingBackend());
  const [ragLmStudioEmbedModelDraft, setRagLmStudioEmbedModelDraft] = useState(() => getRagLmStudioEmbedModelId());

  const refreshRagXenovaStatus = async () => {
    setRagEmbedBackend(getRagEmbeddingBackend());
    setRagLmStudioEmbedModelDraft(getRagLmStudioEmbedModelId());
    setRagXenovaSnap(getRagXenovaConnectionSnapshot());
    try {
      const chunks = await VaultService.getRagChunks();
      setRagIndexedChunks(chunks.length);
    } catch {
      setRagIndexedChunks(null);
    }
  };

  const flushXenovaPipelines = () => {
    resetRagEmbedder();
    resetTransformersNerPipeline();
    resetTranslationPipeline();
    void refreshRagXenovaStatus();
  };

  useEffect(() => {
    setPersistenceHealth(VaultService.getPersistenceHealth());
  }, []);

  useEffect(() => {
    void refreshRagXenovaStatus();
  }, []);

  const checkLmStudio = async () => {
    setLmStudioStatus('checking');
    setLmStudioError('');
    const result = await checkLmStudioConnection();
    if (result.ok) {
      setLmStudioStatus('ok');
    } else {
      setLmStudioStatus('error');
      setLmStudioError('error' in result ? result.error : '');
    }
  };

  const handleLLMProviderChange = (p: LLMProvider) => {
    setLlmProvider(p);
    localStorage.setItem(LLM_PROVIDER_KEY, p);
  };

  const handleOllamaModelChange = (model: string) => {
    setOllamaModel(model);
    localStorage.setItem(OLLAMA_MODEL_KEY, model);
  };

  const checkOllama = async () => {
    setOllamaStatus('checking');
    const ok = await ollamaAvailable();
    setOllamaStatus(ok ? 'ok' : 'error');
    if (ok) {
      const models = await ollamaListModels();
      setOllamaModels(models);
      if (models.length > 0 && !ollamaModel) handleOllamaModelChange(models[0].name);
    } else {
      setOllamaModels([]);
    }
  };

  useEffect(() => {
    if (llmProvider === 'ollama' && ollamaModels.length === 0) checkOllama();
  }, [llmProvider]);

  const handleLocalApiUrlSave = () => {
    const url = (localApiUrl || '').trim() || NEXUS_LOCAL_API_URL_DEFAULT;
    setNexusLocalApiUrl(url);
    setLocalApiUrl(url);
    setLocalApiUrlSaved(true);
    setLmStudioStatus('idle');
    setLmStudioError('');
    setTimeout(() => setLocalApiUrlSaved(false), 2000);
  };

  const VERSION_LOG = [
    { v: "4.2.8", date: "2025-02-26", log: "Fixed Folder Mapping & consolidated API Handshaking to Settings" },
    { v: "4.2.5", date: "2025-02-25", log: "Integrated Dual-Layer Persistence Engine & Mirror Recovery" },
    { v: "4.2.0", date: "2025-02-24", log: "Restored Entity Trust Scores and Manual Keyword Ingestion" },
    { v: "4.0.0", date: "2025-01-28", log: "Initial Nexus Vault Architecture Launch" }
  ];

  const APP_DESCRIPTION = `Documind Nexus is a forensic document intelligence platform. It ingests PDFs into a local vault, runs OCR and local NLP (no API required) to extract text, people, organizations, dates, and keywords, and lets you tag signals, capture intel bits, and add timeline events. Optional AI analysis (Gemini) enriches entities, locations, and context. Use the Library to manage documents, the Reader to review and annotate, the Analysis tab for verdicts and signals, the Timeline for chronology, the Intelligence Wiki for subject profiles, and the Canvas for relationship mapping. All data is stored in your browser (IndexedDB + localStorage).`;

  const FEATURES = [
    { title: "Library & vault", desc: "Import PDFs by file or folder; dedupe and zero-size cleanup; OCR and NLP per document", icon: <Database size={14} /> },
    { title: "OCR engine", desc: "Multi-page PDF text extraction with progress; page thumbnails and transcript view", icon: <Cpu size={14} /> },
    { title: "Local NLP", desc: "People, organizations, dates, and keyword extraction without any API", icon: <ListChecks size={14} /> },
    { title: "Optional AI (Run AI)", desc: "Ollama by default. Gemini and the other providers stay available through one analysis path.", icon: <Zap size={14} /> },
    { title: "Reader", desc: "Read documents with Index, Signals, Intel, and Events sidebars; tag subjects with political lean and trust", icon: <Activity size={14} /> },
    { title: "Active Signal Ledger", desc: "People, entities, authors, publishers with lean and trust; auto-filled from NLP/OCR", icon: <ShieldCheck size={14} /> },
    { title: "Intel & Events", desc: "Information bits (Insight, Quote, etc.) and date-based events that appear in the Timeline tab", icon: <Layers size={14} /> },
    { title: "Analysis", desc: "Verdict matrix, rationale, AI context, signals, and subjects for the current document", icon: <CheckCircle2 size={14} /> },
    { title: "Timeline", desc: "Chronology ledger of all events from documents, sorted by date", icon: <History size={14} /> },
    { title: "Intelligence Wiki", desc: "Subject profiles (people, entities, authors, publishers); blank profiles on add", icon: <Globe size={14} /> },
    { title: "Analytics", desc: "Subject pie chart (people, entities, authors, publishers) and keyword density", icon: <Activity size={14} /> },
    { title: "Graph library", desc: "Spreadsheet of local JSON (optional kg_extractor output). Neo4j only when Advanced is on.", icon: <Network size={14} /> },
    { title: "Forensic Canvas", desc: "Knowledge graph (entities + relations) and relationship mapping with intelligence bank", icon: <Layers size={14} /> },
    { title: "Web Research", desc: "Search grounding and intel report export", icon: <Search size={14} /> },
    { title: "Geo-Spatial", desc: "Location intel with Google Maps grounding (optional)", icon: <Globe size={14} /> },
    { title: "Voice Interrogation", desc: "Real-time audio forensic link (optional)", icon: <Mic size={14} /> },
    { title: "Vault & backup", desc: "Export/import vault, mirror sync, atomic wipe; all data in browser", icon: <ShieldCheck size={14} /> }
  ];

  return {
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
  };
}

export type SettingsController = ReturnType<typeof useSettingsController>;

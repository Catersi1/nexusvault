
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Brain, Moon, Sun, Database, RefreshCw, 
  Zap, History, ShieldAlert, FileText, Globe,
  Loader2, Activity, Sparkles, BookOpen, Key, Settings,
  ShoppingBag, Landmark, Search, Users, Menu, X, Crown, Network
} from 'lucide-react';
import { ProjectTab, DocumentData, CaseLogic, CanvasNode, CanvasLink, BountyQuestion, ForensicWiki, ManualSignal, RagChunk, Entity, EntityRegistry } from './types';
import { GeminiService } from './services/geminiService';
import { extractEntitiesWithTransformers } from './services/transformersNerService';
import { getLLMProvider, getOllamaModel, analyzeDocumentOllama, ollamaAvailable } from './services/ollamaService';
import { analyzeDocumentWithLmStudio, checkLmStudioConnection, extractRelationsFromDocumentLmStudio } from './services/lmStudioService';
import { analyzeDocumentWithGrok, hasGrokApiKey } from './services/GrokService';
import { analyzeDocumentWithKimi, hasKimiApiKey } from './services/KimiService';
import { analyzeDocumentWithClaude, hasClaudeApiKey } from './services/ClaudeService';
import { buildGraph, deserializeGraph, serializeGraph, addFromAiRelations, type SerializedGraphState } from './services/GraphService';
import { VaultService } from './services/vaultService';
import { buildChunksFromVault, embedAndStoreChunks, retrieve } from './services/RagService';
import { isTagalogHeuristic, translateTagalogToEnglish } from './services/TranslationService';
import { getMinimizeApiCalls, setMinimizeApiCalls as persistMinimizeApi, getApiCallsSession, incrementApiCallsSession, resetApiCallsSession, hashForCache, keywordOverlapScore } from './utils/llmCacheUtils';
import {
  mergeEntitiesIntoManualSignals,
  applyEntityRegistryToSignals,
} from './utils/entityRegistryUtils';
import {
  entityPairSuppressionKey,
  filterEntitiesWithSuppressions,
  filterLocationsWithSuppressions,
  filterTimelineWithSuppressions,
  suppressionSetsFromDoc,
} from './utils/reprocessSuppressions';
import LibraryView from './components/LibraryView';
import CaseLogicView from './components/CaseLogicView';
import AnalyticsView from './components/AnalyticsView';
import AnalysisDashboard from './components/AnalysisDashboard';
import TimelineView from './components/TimelineView';
import ForensicCanvas from './components/ForensicCanvas';
import LocationsView from './components/LocationsView';
import ReaderView from './components/ReaderView';
import SettingsView from './components/SettingsView';
import PublicMarketplace from './components/PublicMarketplace';
import IntelligenceWiki from './components/IntelligenceWiki';
import WebResearchView from './components/WebResearchView';
import KgLibraryView, { type KgLibraryCanvasPayload } from './components/KgLibraryView';
import {
  resolveNeo4jBridgeUrlForFetch,
  neo4jBridgeHealth,
  neo4jBridgeSyncNexusVault,
  writeNeo4jHealthSnapshot,
} from './services/neo4jBridgeService';
import { buildNexusVaultNeo4jPayload } from './services/nexusNeo4jVaultPayload';

function normalizeDocEntities(entities: { name: string; type: string }[] | undefined | null): Entity[] {
  return (entities || []).map((entity) => {
    const rawType = (entity.type || '').toLowerCase();
    let type: Entity['type'] = 'Other';
    if (rawType === 'person') type = 'Person';
    else if (rawType === 'org' || rawType === 'organization' || rawType === 'entity' || rawType === 'company') type = 'Org';
    else if (rawType === 'gov' || rawType === 'government') type = 'Gov';
    else if (rawType === 'object' || rawType === 'document') type = 'Object';
    return { name: entity.name, type };
  });
}

function recoverStaleProcessingDoc(doc: DocumentData): DocumentData {
  if (doc.status !== 'processing') return doc;
  const hasRecoveredContent = Boolean(doc.textContent?.trim()) || (doc.pagePreviews?.length ?? 0) > 0 || doc.hasAiAnalysis;
  return {
    ...doc,
    status: hasRecoveredContent ? 'complete' : 'pending',
    ocrProgress: hasRecoveredContent ? 100 : 0,
  };
}

declare global {
  interface AIStudio {
    hasSelectedApiKey: () => Promise<boolean>;
    openSelectKey: () => Promise<void>;
  }
  interface Window {
    aistudio?: AIStudio;
    pdfjsLib: any;
    webkitAudioContext: typeof AudioContext;
  }
}

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ProjectTab>(() => {
    try {
      const v = localStorage.getItem('nexus_active_tab');
      if (v && (Object.values(ProjectTab) as string[]).includes(v)) return v as ProjectTab;
    } catch {
      /* ignore */
    }
    return ProjectTab.LIBRARY;
  });
  const [documents, setDocuments] = useState<DocumentData[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<DocumentData | null>(null);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [mappingProgress, setMappingProgress] = useState(0);
  const [nlpRunningDocId, setNlpRunningDocId] = useState<string | null>(null);
  const [runAiRunningDocId, setRunAiRunningDocId] = useState<string | null>(null);
  const [runAiProgress, setRunAiProgress] = useState(0);
  
  const [isSystemReady, setIsSystemReady] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  
  const [canvasNodes, setCanvasNodes] = useState<CanvasNode[]>([]);
  const [canvasLinks, setCanvasLinks] = useState<CanvasLink[]>([]);
  const [graphSerialized, setGraphSerialized] = useState<SerializedGraphState | null>(null);
  const [autoGraphEnabled, setAutoGraphEnabled] = useState(true);
  const [ragEnabled, setRagEnabled] = useState(true);
  const [maxRagChunks, setMaxRagChunks] = useState(8);
  const [autoTranslateTagalog, setAutoTranslateTagalog] = useState(false);
  const [showTranslationProgress, setShowTranslationProgress] = useState(true);
  const [maxTranslationChunkSize, setMaxTranslationChunkSize] = useState(2500);
  const [minimizeApiCalls, setMinimizeApiCallsState] = useState(true);
  const [deepAiScanEnabled, setDeepAiScanEnabled] = useState(false);
  const [autoNeo4jSync, setAutoNeo4jSync] = useState(false);
  const [apiCallsSession, setApiCallsSession] = useState(0);
  /** Library scroll: ref only — avoids re-rendering the whole app on every scroll tick. */
  const libraryScrollTopRef = useRef(0);
  const [entityRegistry, setEntityRegistry] = useState<EntityRegistry>({});

  const setMinimizeApiCalls = useCallback((v: boolean) => {
    setMinimizeApiCallsState(v);
    persistMinimizeApi(v);
  }, []);

  const setDeepAiScan = useCallback((v: boolean) => {
    setDeepAiScanEnabled(v);
    try {
      localStorage.setItem('nexus_deep_ai_scan', v ? 'true' : 'false');
    } catch (_) {}
  }, []);

  const [caseLogic, setCaseLogic] = useState<CaseLogic>({
    hypothesis: 'Initial forensic sweep active.',
    aiHypothesis: '',
    facts: [],
    actors: []
  });

  const [bounties, setBounties] = useState<BountyQuestion[]>([]);
  const [wikis, setWikis] = useState<ForensicWiki[]>([]);
  const [ragChunks, setRagChunks] = useState<RagChunk[]>([]);

  const [otherTabDetected, setOtherTabDetected] = useState(false);
  const [activeTaskCount, setActiveTaskCount] = useState(0);
  const [systemIssues, setSystemIssues] = useState<{ id: string; message: string; at: number }[]>([]);
  const processingQueueRef = useRef<string[]>([]);

  const addSystemIssue = useCallback((message: string) => {
    if (!message?.trim()) return;
    setSystemIssues(prev => {
      const next = [{ id: `issue-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, message: message.trim(), at: Date.now() }, ...prev];
      return next.slice(0, 30);
    });
  }, []);

  const importKgLibraryToCanvas = useCallback((payload: KgLibraryCanvasPayload) => {
    const toCanvasId = (raw: string) =>
      `kglib-${raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120)}`;
    const idMap = new Map<string, string>();
    payload.nodes.forEach((n) => idMap.set(n.id, toCanvasId(n.id)));

    setCanvasNodes((prev) => {
      const existing = new Set(prev.map((n) => n.id));
      const newOnes: CanvasNode[] = [];
      let i = 0;
      for (const n of payload.nodes) {
        const cid = idMap.get(n.id)!;
        if (existing.has(cid)) continue;
        existing.add(cid);
        const col = i % 10;
        const row = Math.floor(i / 10);
        newOnes.push({
          id: cid,
          type: 'node',
          label: n.name || n.id,
          x: 140 + col * 110,
          y: 140 + row * 95,
          graphType: 'forensic',
          refId: n.id,
        });
        i++;
      }
      return [...prev, ...newOnes];
    });
    setCanvasLinks((prev) => {
      const existingLink = new Set(prev.map((l) => `${l.sourceId}|${l.targetId}|${l.label || ''}`));
      const newLinks: CanvasLink[] = [];
      let linkIdx = 0;
      for (const l of payload.links) {
        const s = idMap.get(l.source);
        const t = idMap.get(l.target);
        if (!s || !t) continue;
        const key = `${s}|${t}|${l.type || ''}`;
        if (existingLink.has(key)) continue;
        existingLink.add(key);
        newLinks.push({
          id: `kglib-link-${linkIdx++}-${s}-${t}`,
          sourceId: s,
          targetId: t,
          label: l.type || 'related',
          graphType: 'forensic',
        });
      }
      return [...prev, ...newLinks];
    });
    setActiveTab(ProjectTab.CANVAS);
  }, []);

  const pushVaultToNeo4j = useCallback(async () => {
    const base = resolveNeo4jBridgeUrlForFetch();
    const payload = await buildNexusVaultNeo4jPayload(documents, ragChunks, wikis, caseLogic, graphSerialized);
    return neo4jBridgeSyncNexusVault(base, payload);
  }, [documents, ragChunks, wikis, caseLogic, graphSerialized]);

  const neo4jAutoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const neo4jPushInFlightRef = useRef(false);
  const neo4jHealthFailNotifiedRef = useRef(false);

  useEffect(() => {
    if (!isHydratedRef.current || !isSystemReady || bootError || uploading || !autoNeo4jSync) {
      if (neo4jAutoTimerRef.current) {
        clearTimeout(neo4jAutoTimerRef.current);
        neo4jAutoTimerRef.current = null;
      }
      return;
    }

    if (neo4jAutoTimerRef.current) clearTimeout(neo4jAutoTimerRef.current);
    neo4jAutoTimerRef.current = setTimeout(async () => {
      neo4jAutoTimerRef.current = null;
      if (!isHydratedRef.current || uploading || neo4jPushInFlightRef.current) return;
      neo4jPushInFlightRef.current = true;
      try {
        const base = resolveNeo4jBridgeUrlForFetch();
        const health = await neo4jBridgeHealth(base);
        if (!health.ok) {
          writeNeo4jHealthSnapshot({
            ok: false,
            message: health.error || 'Bridge unreachable',
            fetchBase: base,
            at: Date.now(),
          });
          if (!neo4jHealthFailNotifiedRef.current) {
            neo4jHealthFailNotifiedRef.current = true;
            addSystemIssue(
              `Neo4j auto-sync: bridge unreachable (${health.error || 'unknown'}). Run: NEO4J_PASSWORD=… npm run neo4j-bridge — Using: ${base}`
            );
          }
          return;
        }
        neo4jHealthFailNotifiedRef.current = false;
        const payload = await buildNexusVaultNeo4jPayload(documents, ragChunks, wikis, caseLogic, graphSerialized);
        const r = await neo4jBridgeSyncNexusVault(base, payload);
        if (!r.ok) {
          writeNeo4jHealthSnapshot({
            ok: false,
            message: r.error || 'Vault sync failed',
            neo4jUri: health.neo4jUri,
            fetchBase: base,
            at: Date.now(),
          });
          addSystemIssue(`Neo4j auto-sync failed: ${r.error || 'unknown error'}`);
        } else {
          writeNeo4jHealthSnapshot({
            ok: true,
            message: health.neo4jUri ? `Vault synced — Neo4j ${health.neo4jUri}` : 'Vault synced — bridge OK',
            neo4jUri: health.neo4jUri,
            fetchBase: base,
            at: Date.now(),
          });
        }
      } catch (e) {
        addSystemIssue(`Neo4j auto-sync error: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        neo4jPushInFlightRef.current = false;
      }
    }, 50_000);

    return () => {
      if (neo4jAutoTimerRef.current) {
        clearTimeout(neo4jAutoTimerRef.current);
        neo4jAutoTimerRef.current = null;
      }
    };
  }, [
    autoNeo4jSync,
    isSystemReady,
    bootError,
    uploading,
    documents,
    ragChunks,
    wikis,
    caseLogic,
    graphSerialized,
    addSystemIssue,
  ]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const ocrReuploadInputRef = useRef<HTMLInputElement>(null);
  const ocrReuploadDocIdRef = useRef<string | null>(null);
  const pendingNeuralLinkDocIdRef = useRef<string | null>(null);
  const runAiAfterNlpDocIdRef = useRef<string | null>(null);
  const isSyncingRef = useRef(false);
  const isHydratedRef = useRef(false); // CRITICAL: Strict hydration guard
  const fileCacheRef = useRef<Map<string, File>>(new Map());
  const documentsRef = useRef<DocumentData[]>(documents);
  const activeTaskCountRef = useRef(activeTaskCount);
  const unloadBackupRef = useRef({ documents, caseLogic, canvasNodes, canvasLinks, bounties, wikis, ragChunks, graphSerialized });
  const scheduleRagEmbedRef = useRef<(() => void) | null>(null);
  const graphSerializedRef = useRef<SerializedGraphState | null>(graphSerialized);
  const wikisRef = useRef<ForensicWiki[]>(wikis);
  documentsRef.current = documents;
  activeTaskCountRef.current = activeTaskCount;
  graphSerializedRef.current = graphSerialized;
  wikisRef.current = wikis;
  unloadBackupRef.current = { documents, caseLogic, canvasNodes, canvasLinks, bounties, wikis, ragChunks, graphSerialized };

  const checkKeyStatus = async () => {
    try {
      const selected = await window.aistudio?.hasSelectedApiKey();
      setHasApiKey(!!selected);
    } catch (e) {
      setHasApiKey(false);
    }
  };

  const bootSystem = useCallback(async () => {
    try {
      let cachedDocs = await VaultService.getAllDocuments();
      let cachedLogic = await VaultService.getProjectState<CaseLogic>("caseLogic");
      let cachedCanvas = await VaultService.getProjectState<any>("canvas");
      let cachedBounties = await VaultService.getProjectState<BountyQuestion[]>("bounties");
      let cachedWikis = await VaultService.getProjectState<ForensicWiki[]>("wikis");
      let cachedRagChunks = await VaultService.getProjectState<RagChunk[]>("ragChunks");

      // Restore from unload backup if user refreshed/closed before debounced sync wrote to IndexedDB
      const unloadBackup = VaultService.getUnloadBackupFull();
      if (unloadBackup && Array.isArray(unloadBackup.documents) && unloadBackup.documents.length > 0) {
        const idbHadFewer = (cachedDocs?.length ?? 0) < unloadBackup.documents.length;
        if (idbHadFewer || (cachedDocs?.length ?? 0) === 0) {
          cachedDocs = unloadBackup.documents;
          if (unloadBackup.caseLogic) cachedLogic = unloadBackup.caseLogic;
          if (unloadBackup.canvas) cachedCanvas = unloadBackup.canvas;
          if (unloadBackup.bounties) cachedBounties = unloadBackup.bounties ?? null;
          if (unloadBackup.wikis) cachedWikis = unloadBackup.wikis ?? null;
          if (unloadBackup.ragChunks) cachedRagChunks = unloadBackup.ragChunks ?? null;
          const unloadGraph = (unloadBackup as { graphSerialized?: SerializedGraphState }).graphSerialized;
          if (unloadGraph) {
            setGraphSerialized(unloadGraph);
            await VaultService.saveProjectState("graph", unloadGraph);
          }
          await VaultService.saveDocumentsBatch(cachedDocs);
          if (cachedLogic) await VaultService.saveProjectState("caseLogic", cachedLogic);
          if (cachedCanvas) await VaultService.saveProjectState("canvas", cachedCanvas);
          if (cachedBounties) await VaultService.saveProjectState("bounties", cachedBounties);
          if (cachedWikis) await VaultService.saveProjectState("wikis", cachedWikis);
          if (cachedRagChunks) await VaultService.saveProjectState("ragChunks", cachedRagChunks);
          VaultService.clearUnloadBackup();
        }
      }

      // Auto-remove zero-size and duplicate documents from vault in background (no UI)
      let docsToUse = cachedDocs || [];
      if (docsToUse.length > 0) {
        let recoveredAnyProcessing = false;
        docsToUse = docsToUse.map((doc) => {
          const recovered = recoverStaleProcessingDoc(doc);
          if (recovered !== doc) recoveredAnyProcessing = true;
          return recovered;
        });
        const zeroSizeIds = docsToUse.filter((d) => parseFloat(d.size) === 0).map((d) => d.id);
        if (zeroSizeIds.length > 0) {
          await VaultService.deleteDocuments(zeroSizeIds);
          docsToUse = docsToUse.filter((d) => !zeroSizeIds.includes(d.id));
        }
        const dupKey = (d: DocumentData) => {
          const name = (d.title.replace(/\\/g, '/').split('/').pop() || d.title).toLowerCase();
          return `${name}|${d.size}`;
        };
        const groups = new Map<string, DocumentData[]>();
        docsToUse.forEach((d) => {
          const k = dupKey(d);
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k)!.push(d);
        });
        const duplicateIds: string[] = [];
        groups.forEach((list) => {
          if (list.length <= 1) return;
          const sorted = [...list].sort((a, b) => {
            const score = (x: DocumentData) => (x.status === 'complete' ? 2 : 0) + (x.hasAiAnalysis ? 1 : 0);
            return score(b) - score(a);
          });
          sorted.slice(1).forEach((d) => duplicateIds.push(d.id));
        });
        if (duplicateIds.length > 0) {
          await VaultService.deleteDocuments(duplicateIds);
          docsToUse = docsToUse.filter((d) => !duplicateIds.includes(d.id));
        }
        if (recoveredAnyProcessing) {
          await VaultService.saveDocumentsBatch(docsToUse);
        }
        localStorage.setItem('nexus_vault_mirror_doc_count', docsToUse.length.toString());
      }
      if (docsToUse.length > 0) setDocuments(docsToUse);
      if (cachedLogic) setCaseLogic(cachedLogic);
      if (cachedBounties) setBounties(cachedBounties);
      if (cachedWikis) setWikis(cachedWikis);
      if (cachedRagChunks && Array.isArray(cachedRagChunks)) setRagChunks(cachedRagChunks);
      if (cachedCanvas) {
        setCanvasNodes(cachedCanvas.nodes || []);
        setCanvasLinks(cachedCanvas.links || []);
      }
      const cachedGraph = await VaultService.getProjectState<SerializedGraphState>('graph');
      if (cachedGraph) setGraphSerialized(cachedGraph);
      const cachedSettings = await VaultService.getProjectState<{
        autoGraphEnabled?: boolean;
        ragEnabled?: boolean;
        maxRagChunks?: number;
        autoTranslateTagalog?: boolean;
        showTranslationProgress?: boolean;
        maxTranslationChunkSize?: number;
        autoNeo4jSync?: boolean;
      }>('settings');
      if (cachedSettings?.autoGraphEnabled !== undefined) setAutoGraphEnabled(cachedSettings.autoGraphEnabled);
      if (cachedSettings?.ragEnabled !== undefined) setRagEnabled(cachedSettings.ragEnabled);
      if (cachedSettings?.autoNeo4jSync !== undefined) setAutoNeo4jSync(!!cachedSettings.autoNeo4jSync);
      if (typeof cachedSettings?.maxRagChunks === 'number' && cachedSettings.maxRagChunks >= 3 && cachedSettings.maxRagChunks <= 15) setMaxRagChunks(cachedSettings.maxRagChunks);
      if (cachedSettings?.autoTranslateTagalog !== undefined) setAutoTranslateTagalog(cachedSettings.autoTranslateTagalog);
      if (cachedSettings?.showTranslationProgress !== undefined) setShowTranslationProgress(cachedSettings.showTranslationProgress);
      if (typeof cachedSettings?.maxTranslationChunkSize === 'number' && cachedSettings.maxTranslationChunkSize >= 1000 && cachedSettings.maxTranslationChunkSize <= 5000) setMaxTranslationChunkSize(cachedSettings.maxTranslationChunkSize);

      const cachedRegistry = await VaultService.getEntityRegistry();
      setEntityRegistry(cachedRegistry);

      setMinimizeApiCallsState(getMinimizeApiCalls());
      setApiCallsSession(getApiCallsSession());
      const savedDeepAi = localStorage.getItem('nexus_deep_ai_scan');
      setDeepAiScanEnabled(savedDeepAi === 'true');

      const savedSelectedId = localStorage.getItem('nexus_selected_id');
      if (savedSelectedId && docsToUse.length > 0) {
        const found = docsToUse.find((d) => d.id === savedSelectedId);
        if (found) setSelectedDoc(found);
      }
      
      const savedDarkMode = localStorage.getItem('nexus_dark_mode');
      if (savedDarkMode) setIsDarkMode(savedDarkMode === 'true');

      await checkKeyStatus();
      
      // Mark as hydrated only AFTER all state updates have potentially fired
      isHydratedRef.current = true;
      setIsSystemReady(true);
      setBootError(null);
    } catch (e: any) {
      console.error("FATAL BOOT FAILURE:", e);
      setBootError(e?.message || "Nexus Registry Handshake Failed.");
    }
  }, []);

  useEffect(() => {
    bootSystem();
  }, [bootSystem]);

  /** If IndexedDB or vault I/O hangs (private mode, disk sync, corrupted DB), don’t spin forever. */
  useEffect(() => {
    if (isSystemReady || bootError) return;
    const id = window.setTimeout(() => {
      setBootError(
        'Startup timed out (vault / IndexedDB). Try: use a normal browser window (not Private/Incognito), allow site data for localhost, close other Nexus tabs, hard-refresh (Cmd+Shift+R). If it persists: Safari → Settings → Advanced → enable "Show Develop menu" → Develop → Empty Caches; or use Chrome. Projects on iCloud Drive can stall—copy the folder to ~/Projects and run npm run dev there. Open DevTools (F12) → Console and note any red errors.'
      );
    }, 30000);
    return () => window.clearTimeout(id);
  }, [isSystemReady, bootError]);

  useEffect(() => {
    try {
      localStorage.setItem('nexus_active_tab', activeTab);
    } catch {
      /* ignore */
    }
  }, [activeTab]);

  useEffect(() => {
    if (!isSystemReady) return;
    if (!selectedDoc && activeTab === ProjectTab.READER) {
      setActiveTab(ProjectTab.LIBRARY);
    }
  }, [isSystemReady, selectedDoc, activeTab]);

  // Single-instance: detect other tabs at same origin to avoid LM Studio / vault issues
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const warnOtherTab = localStorage.getItem('nexus_warn_other_tab') !== 'false';
    if (!warnOtherTab) return;
    const tabId = `nexus-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const ch = new BroadcastChannel('nexus-instance');
    ch.postMessage({ type: 'ping', id: tabId });
    const onMsg = (e: MessageEvent) => {
      const { type, id } = e.data || {};
      if (type === 'ping' && id !== tabId) ch.postMessage({ type: 'pong', id: tabId });
      if (type === 'pong' && id !== tabId) setOtherTabDetected(true);
    };
    ch.addEventListener('message', onMsg);
    return () => { ch.removeEventListener('message', onMsg); ch.close(); };
  }, []);

  // Save state to localStorage on unload/refresh so next load in same origin restores it (handles refresh before debounced sync)
  useEffect(() => {
    const saveBackup = () => {
      const { documents: docs, caseLogic: logic, canvasNodes: nodes, canvasLinks: links, bounties: b, wikis: w, ragChunks: r, graphSerialized: g } = unloadBackupRef.current;
      VaultService.saveUnloadBackup({
        documents: docs,
        caseLogic: logic,
        canvas: nodes.length || links.length ? { nodes, links } : null,
        bounties: b,
        wikis: w,
        ragChunks: r,
        graphSerialized: g ?? undefined,
      });
    };
    const onUnload = () => saveBackup();
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);

  useEffect(() => {
    // PROTECTIVE GUARD: Never sync unless hydration from disk is confirmed complete
    if (!isHydratedRef.current || !isSystemReady || uploading || bootError) return;
    
    const syncToVault = async () => {
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      setIsSaving(true);
      try {
        await Promise.all([
          VaultService.saveProjectState("caseLogic", caseLogic),
          VaultService.saveProjectState("canvas", { nodes: canvasNodes, links: canvasLinks }),
          VaultService.saveProjectState("bounties", bounties),
          VaultService.saveProjectState("wikis", wikis),
          VaultService.saveProjectState("ragChunks", ragChunks),
          VaultService.saveProjectState("settings", {
            autoGraphEnabled,
            ragEnabled,
            maxRagChunks,
            autoTranslateTagalog,
            showTranslationProgress,
            maxTranslationChunkSize,
            autoNeo4jSync,
          }),
          graphSerialized ? VaultService.saveProjectState("graph", graphSerialized) : Promise.resolve(),
          documents.length > 0 ? VaultService.saveDocumentsBatch(documents) : Promise.resolve()
        ]);
        localStorage.setItem('nexus_dark_mode', isDarkMode.toString());
        if (selectedDoc) localStorage.setItem('nexus_selected_id', selectedDoc.id);
      } catch (e) {
        console.error("Vault Sync Failure:", e);
      } finally {
        setTimeout(() => {
          setIsSaving(false);
          isSyncingRef.current = false;
        }, 1500);
      }
    };

    const timer = setTimeout(syncToVault, 800); // Persist sooner so refresh/reopen in same instance keeps changes
    return () => clearTimeout(timer);
  }, [documents, selectedDoc, caseLogic, isDarkMode, canvasNodes, canvasLinks, ragChunks, isSystemReady, uploading, bounties, wikis, bootError, graphSerialized, autoGraphEnabled, ragEnabled, maxRagChunks, autoTranslateTagalog, showTranslationProgress, maxTranslationChunkSize, autoNeo4jSync]);

  const handleUpdateDoc = useCallback(async (updatedDoc: DocumentData) => {
    setDocuments(prev => prev.map(d => d.id === updatedDoc.id ? updatedDoc : d));
    setSelectedDoc(prev => (prev?.id === updatedDoc.id ? updatedDoc : prev));
    if (isHydratedRef.current) await VaultService.saveDocument(updatedDoc);
  }, []);

  const processSingleDoc = useCallback(async (docId: string) => {
    const doc = documentsRef.current.find(d => d.id === docId);
    if (!doc) return;
    if (doc.status === 'processing') return;

    let file = fileCacheRef.current.get(docId);
    if (!file) {
      const stored = await VaultService.getPdfFile(docId);
      if (stored) {
        file = new File([stored], doc.title, { type: 'application/pdf' });
        fileCacheRef.current.set(docId, file);
      } else {
        ocrReuploadDocIdRef.current = docId;
        ocrReuploadInputRef.current?.click();
        return;
      }
    }

    const currentTaskCount = activeTaskCountRef.current;
    if (currentTaskCount >= 2) {
      if (!processingQueueRef.current.includes(docId)) {
        processingQueueRef.current.push(docId);
        setDocuments(prev => prev.map(d => d.id === docId ? { ...d, status: 'pending' } : d));
      }
      return;
    }

    setActiveTaskCount(prev => prev + 1);
    activeTaskCountRef.current = currentTaskCount + 1;
    setDocuments(prev => prev.map(d => d.id === docId ? { ...d, status: 'processing', ocrProgress: 0 } : d));

    let lastReportedProgress = 0;

    try {
      const { text, previews } = await GeminiService.extractTextFromPDF(file, (prog) => {
        if (prog >= lastReportedProgress + 5 || prog === 100) {
          lastReportedProgress = prog;
          setDocuments(prev => prev.map(d => d.id === docId ? { ...d, ocrProgress: prog } : d));
        }
      });
      const localMeta = GeminiService.performLocalHeuristicAnalysis(text);
      const extractedAuthorPublisher = GeminiService.extractAuthorAndPublisher(text);
      const registry = await VaultService.getEntityRegistry();
      const pinnedSkip = new Set(Object.keys(registry));
      const { signalKeys: suppressSignals } = suppressionSetsFromDoc(doc);
      const merged = mergeEntitiesIntoManualSignals(doc.manualSignals || [], localMeta.entities || [], {
        skipIfPinnedKey: pinnedSkip,
        suppressEntityKeys: suppressSignals,
      });
      const manualSignals = applyEntityRegistryToSignals(merged, registry);
      const detectedAuthor = extractedAuthorPublisher.author?.trim() || undefined;
      const detectedPublisher = extractedAuthorPublisher.publisher?.trim() || undefined;
      const updated: DocumentData = {
        ...doc,
        status: 'complete',
        textContent: text,
        pagePreviews: previews,
        ...localMeta,
        entities: normalizeDocEntities(localMeta.entities),
        manualSignals,
        timeline: doc.timeline ?? [],
        author: detectedAuthor ?? doc.author,
        publisher: detectedPublisher ?? doc.publisher,
        authorAutoDetected: detectedAuthor ? true : doc.authorAutoDetected,
        publisherAutoDetected: detectedPublisher ? true : doc.publisherAutoDetected,
      };
      await handleUpdateDoc(updated);
      fileCacheRef.current.delete(docId);
      setStatusMessage('OCR complete');
      setTimeout(() => setStatusMessage(''), 3000);
      if (pendingNeuralLinkDocIdRef.current === docId) {
        pendingNeuralLinkDocIdRef.current = null;
        try {
          await handleDeepScanRef.current?.(updated);
        } catch (_) {
          // Already marked error in handleDeepScan on failure
        }
      }
    } catch (err) {
      setDocuments(prev => prev.map(d => d.id === docId ? { ...d, status: 'error' } : d));
      setStatusMessage('OCR failed');
      addSystemIssue('OCR failed — check file and try again or use Redo OCR.');
      setTimeout(() => setStatusMessage(''), 3000);
    } finally {
      setActiveTaskCount(prev => prev - 1);
      activeTaskCountRef.current = Math.max(0, activeTaskCountRef.current - 1);
      const nextId = processingQueueRef.current.shift();
      if (nextId) processSingleDoc(nextId);
    }
  }, [handleUpdateDoc, addSystemIssue]);

  const processSingleDocRef = useRef(processSingleDoc);
  processSingleDocRef.current = processSingleDoc;
  const runOcr = useCallback((docId: string) => {
    processSingleDocRef.current(docId);
  }, []);

  const handleBatchProcess = useCallback(async () => {
    const pending = documentsRef.current.filter(d => d.status === 'pending');
    if (pending.length === 0) return;
    setUploading(true);
    setStatusMessage(`Mobilizing Intelligence Workers...`);

    pending.forEach(doc => {
      if (!processingQueueRef.current.includes(doc.id)) {
        processingQueueRef.current.push(doc.id);
      }
    });

    for (let i = 0; i < 2; i++) {
      const nextId = processingQueueRef.current.shift();
      if (nextId) processSingleDocRef.current(nextId);
    }

    setUploading(false);
    setStatusMessage('');
  }, []);

  const handleReEmbedVault = useCallback(async () => {
    const docs = documentsRef.current;
    const w = wikisRef.current;
    const sources = buildChunksFromVault(docs, w, caseLogic);
    if (sources.length === 0) {
      setStatusMessage('RAG: No content to embed. Add documents or run Process first.');
      setTimeout(() => setStatusMessage(''), 4000);
      return;
    }
    setStatusMessage('RAG: Loading embedder…');
    try {
      const n = await embedAndStoreChunks(sources, (phase, p) =>
        setStatusMessage(phase === 'loading' ? `RAG: Loading model… ${p}%` : `RAG: Embedding… ${p}%`)
      );
      setStatusMessage(`RAG: ${n} chunks embedded`);
      setTimeout(() => setStatusMessage(''), 3000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatusMessage(`RAG failed: ${msg.slice(0, 80)}`);
      addSystemIssue(`RAG embed failed: ${msg}`);
      setTimeout(() => setStatusMessage(''), 6000);
    }
  }, [caseLogic, addSystemIssue]);

  scheduleRagEmbedRef.current = useCallback(() => {
    if (!ragEnabled) return;
    setTimeout(() => {
      handleReEmbedVault().catch(() => {});
    }, 800);
  }, [ragEnabled, handleReEmbedVault]);

  const handleDeepScan = useCallback(async (doc: DocumentData) => {
    if (doc.status !== 'complete') { alert("Unit must be initialized first."); return; }
    setNlpRunningDocId(doc.id);
    const fromRef = documentsRef.current.find(d => d.id === doc.id);
    const latestDoc = (doc.textContent && doc.status === 'complete') ? doc : (fromRef || doc);
    setDocuments(prev => prev.map(d => d.id === doc.id ? { ...d, status: 'processing' } : d));
    try {
      let textContent = latestDoc.textContent ?? '';
      let translatedText: string | undefined = latestDoc.translatedText;
      if (autoTranslateTagalog && textContent.length >= 100 && isTagalogHeuristic(textContent)) {
        try {
          if (showTranslationProgress) setStatusMessage('Translation: loading model…');
          translatedText = await translateTagalogToEnglish(textContent, maxTranslationChunkSize, (phase, pct) => {
            if (showTranslationProgress) setStatusMessage(phase === 'loading' ? `Translation: loading… ${pct}%` : `Translation: ${pct}%`);
          });
          if (showTranslationProgress) setStatusMessage('Translation done. Running NER…');
        } catch (e) {
          console.warn('Tagalog translation failed, using original text:', e);
          translatedText = undefined;
        }
      }
      const textForNer = (translatedText && translatedText.trim().length > 0) ? translatedText : textContent;
      let transformerEntities: { name: string; type: string }[] = [];
      try {
        transformerEntities = await extractEntitiesWithTransformers(textForNer, (pct) => {
          setStatusMessage(pct < 100 ? `NER… ${pct}%` : '');
        });
      } catch (_) {
        // Fallback to heuristic-only; analysis.entities used below
      }
      const analysis = GeminiService.performLocalNer(latestDoc.title, textForNer);
      const seen = new Set<string>();
      const combinedEntities: { name: string; type: string }[] = [];
      const { signalKeys, locationKeys, timelineKeys } = suppressionSetsFromDoc(latestDoc);
      for (const e of [...transformerEntities, ...(analysis.entities || [])]) {
        const name = e.name.trim();
        if (!name) continue;
        const pairKey = entityPairSuppressionKey(e);
        if (seen.has(pairKey)) continue;
        if (signalKeys.has(pairKey)) continue;
        seen.add(pairKey);
        combinedEntities.push({ name, type: e.type });
      }
      let locations = analysis.locations || [];
      if (locations.length > 0) {
        const geocoded = await GeminiService.geocodeLocations(locations.map((l: { name: string }) => l.name));
        locations = geocoded.length > 0 ? geocoded : locations;
      }
      locations = filterLocationsWithSuppressions(locations, locationKeys);
      const timeline = filterTimelineWithSuppressions(
        (analysis.timeline || []).map((e: any, i: number) => ({
          id: e.id || `ner-${Date.now()}-${i}`,
          date: e.date || '',
          event: e.event || '',
          isAiGenerated: false
        })),
        timelineKeys
      );
      const registry = await VaultService.getEntityRegistry();
      const pinnedSkip = new Set(Object.keys(registry));
      const merged = mergeEntitiesIntoManualSignals(latestDoc.manualSignals || [], combinedEntities, {
        skipIfPinnedKey: pinnedSkip,
        suppressEntityKeys: signalKeys,
      });
      const manualSignals = applyEntityRegistryToSignals(merged, registry);
      const detectedAuthor = typeof analysis.author === 'string' && analysis.author.trim() ? analysis.author.trim() : undefined;
      const detectedPublisher = typeof analysis.publisher === 'string' && analysis.publisher.trim() ? analysis.publisher.trim() : undefined;
      const updated: DocumentData = {
        ...latestDoc,
        status: 'complete',
        hasAiAnalysis: true,
        title: analysis.suggested_title || latestDoc.title,
        textContent: latestDoc.textContent,
        translatedText: translatedText ?? latestDoc.translatedText,
        aiContext: analysis.ai_context ?? '',
        docCategory: analysis.doc_type || 'Forensic Unit',
        entities: normalizeDocEntities(combinedEntities),
        locations,
        timeline,
        hotWords: analysis.hotWords || [],
        manualSignals,
        author: detectedAuthor ?? latestDoc.author,
        publisher: detectedPublisher ?? latestDoc.publisher,
        authorAutoDetected: detectedAuthor ? true : latestDoc.authorAutoDetected,
        publisherAutoDetected: detectedPublisher ? true : latestDoc.publisherAutoDetected,
      };
      await handleUpdateDoc(updated);
      if (autoGraphEnabled) {
        const docs = documentsRef.current.map(d => d.id === doc.id ? updated : d);
        const next = buildGraph(docs, wikisRef.current, graphSerializedRef.current);
        setGraphSerialized(next);
      }
      setStatusMessage('NLP complete');
      setTimeout(() => setStatusMessage(''), 3000);
      scheduleRagEmbedRef.current?.();
      if (runAiAfterNlpDocIdRef.current === doc.id) {
        runAiAfterNlpDocIdRef.current = null;
        const allowRunAi = !minimizeApiCalls || deepAiScanEnabled;
        if (allowRunAi) {
          try {
            await handleRunAiScanRef.current?.(updated);
          } catch (_) {
            // Error already surfaced in handleRunAiScan
          }
        } else {
          setStatusMessage('Process complete (Run AI skipped — enable Deep AI Scan in Settings to run after Process)');
          setTimeout(() => setStatusMessage(''), 4000);
        }
      }
    } catch (err) {
      console.error('NLP failed:', err);
      setDocuments(prev => prev.map(d => d.id === doc.id ? { ...d, status: 'complete' } : d));
      setStatusMessage('NLP failed — try Redo NLP or check console');
      addSystemIssue(`NLP failed: ${err instanceof Error ? err.message : String(err)}`);
      setTimeout(() => setStatusMessage(''), 4000);
      runAiAfterNlpDocIdRef.current = null;
    } finally {
      setNlpRunningDocId(null);
    }
  }, [handleUpdateDoc, addSystemIssue, autoGraphEnabled, autoTranslateTagalog, showTranslationProgress, maxTranslationChunkSize, minimizeApiCalls, deepAiScanEnabled]);

  const handleRunAiScan = useCallback(async (doc: DocumentData) => {
    if (doc.status !== 'complete') { alert("Unit must be initialized first."); return; }
    const provider = getLLMProvider();

    // Pre-flight: fail fast with a clear message so user knows exactly what to fix
    if (provider === 'gemini') {
      if (!GeminiService.hasGeminiApiKey()) {
        const msg = 'Run AI failed: Add GEMINI_API_KEY to .env in project root and restart dev server (npm run dev).';
        setStatusMessage(msg);
        addSystemIssue(msg);
        setTimeout(() => setStatusMessage(''), 8000);
        return;
      }
    } else if (provider === 'ollama') {
      const ok = await ollamaAvailable();
      if (!ok) {
        const msg = 'Run AI failed: Ollama is not running. Start it with: ollama serve';
        setStatusMessage(msg);
        addSystemIssue(msg);
        setTimeout(() => setStatusMessage(''), 8000);
        return;
      }
    } else if (provider === 'lmstudio') {
      const result = await checkLmStudioConnection();
      if (!result.ok) {
        const msg = `Run AI failed: ${'error' in result ? result.error : 'LM Studio connection failed.'}`;
        setStatusMessage(msg);
        addSystemIssue(msg);
        setTimeout(() => setStatusMessage(''), 8000);
        return;
      }
    } else if (provider === 'grok') {
      if (!hasGrokApiKey()) {
        const msg = 'Run AI failed: Grok API key not set. Configure it in Settings.';
        setStatusMessage(msg);
        addSystemIssue(msg);
        setTimeout(() => setStatusMessage(''), 8000);
        return;
      }
    } else if (provider === 'kimi') {
      if (!hasKimiApiKey()) {
        const msg = 'Run AI failed: Kimi API key not set. Configure it in Settings.';
        setStatusMessage(msg);
        addSystemIssue(msg);
        setTimeout(() => setStatusMessage(''), 8000);
        return;
      }
    } else if (provider === 'claude') {
      if (!hasClaudeApiKey()) {
        const msg = 'Run AI failed: Claude API key not set. Configure it in Settings.';
        setStatusMessage(msg);
        addSystemIssue(msg);
        setTimeout(() => setStatusMessage(''), 8000);
        return;
      }
    }

    setRunAiRunningDocId(doc.id);
    setRunAiProgress(0);
    const progressInterval = setInterval(() => {
      setRunAiProgress((p) => (p < 85 ? p + 12 : p));
    }, 800);
    try {
      let analysis: any;
      if (provider === 'ollama') {
        analysis = await analyzeDocumentOllama(getOllamaModel(), doc.title, doc.textContent || '');
      } else if (provider === 'lmstudio') {
        let ragContext: string | undefined;
        if (ragEnabled) {
          try {
            const query = `${doc.title} ${(doc.aiContext || doc.textContent || '').slice(0, 500)}`;
            const { contextString } = await retrieve(query, maxRagChunks);
            ragContext = contextString;
          } catch (_) { /* non-fatal */ }
        }
        analysis = await analyzeDocumentWithLmStudio(doc.title, doc.textContent || '', doc.pagePreviews || [], ragContext);
      } else if (provider === 'grok' || provider === 'kimi' || provider === 'claude') {
        // Cloud alternates: use RAG + local minimize logic, similar to Gemini but without cache for now
        const query = `${doc.title} ${(doc.aiContext || doc.textContent || '').slice(0, 500)}`;
        let ragContext: string | undefined;
        if (ragEnabled) {
          try {
            const { contextString } = await retrieve(query, Math.min(5, maxRagChunks));
            ragContext = contextString;
          } catch (_) { /* non-fatal */ }
        }
        if (minimizeApiCalls && ragContext && keywordOverlapScore(query, ragContext) >= 0.8) {
          const local = GeminiService.performLocalNer(doc.title, doc.textContent);
          analysis = {
            suggested_title: doc.title,
            doc_type: local.doc_type,
            ai_context: ragContext.slice(0, 2000),
            full_ocr_text: doc.textContent,
            entities: local.entities,
            locations: local.locations,
            timeline: local.timeline,
            hotWords: local.hotWords,
            author: doc.author,
            publisher: doc.publisher
          };
        } else if (!navigator.onLine) {
          const lmOk = await checkLmStudioConnection();
          if (lmOk.ok) {
            analysis = await analyzeDocumentWithLmStudio(doc.title, doc.textContent || '', doc.pagePreviews || [], ragContext);
          } else {
            const ollamaOk = await ollamaAvailable();
            if (ollamaOk) analysis = await analyzeDocumentOllama(getOllamaModel(), doc.title, doc.textContent || '');
            else throw new Error('Offline — use LM Studio or Ollama, or go online for cloud providers.');
          }
        } else {
          if (provider === 'grok') {
            analysis = await analyzeDocumentWithGrok(doc.title, doc.textContent || '', ragContext);
          } else if (provider === 'kimi') {
            analysis = await analyzeDocumentWithKimi(doc.title, doc.textContent || '', ragContext);
          } else {
            analysis = await analyzeDocumentWithClaude(doc.title, doc.textContent || '', ragContext);
          }
        }
      } else {
        // Gemini path: minimize API with RAG overlap, cache, then call
        const query = `${doc.title} ${(doc.aiContext || doc.textContent || '').slice(0, 500)}`;
        let ragContext: string | undefined;
        if (ragEnabled) {
          try {
            const { contextString } = await retrieve(query, Math.min(5, maxRagChunks));
            ragContext = contextString;
          } catch (_) { /* non-fatal */ }
        }
        if (minimizeApiCalls && ragContext && keywordOverlapScore(query, ragContext) >= 0.8) {
          const local = GeminiService.performLocalNer(doc.title, doc.textContent);
          analysis = {
            suggested_title: doc.title,
            doc_type: local.doc_type,
            ai_context: ragContext.slice(0, 2000),
            full_ocr_text: doc.textContent,
            entities: local.entities,
            locations: local.locations,
            timeline: local.timeline,
            hotWords: local.hotWords,
            author: doc.author,
            publisher: doc.publisher
          };
        } else if (!navigator.onLine) {
          const lmOk = await checkLmStudioConnection();
          if (lmOk.ok) {
            analysis = await analyzeDocumentWithLmStudio(doc.title, doc.textContent || '', doc.pagePreviews || [], ragContext);
          } else {
            const ollamaOk = await ollamaAvailable();
            if (ollamaOk) analysis = await analyzeDocumentOllama(getOllamaModel(), doc.title, doc.textContent || '');
            else throw new Error('Offline — use LM Studio or Ollama, or go online for Gemini.');
          }
        } else {
          const textForGemini = ragContext ? ragContext.slice(0, 3000) + '\n\n---\n\n' + (doc.textContent || '') : (doc.textContent || '');
          const cacheKey = hashForCache('runAi:' + doc.id + ':' + doc.title + ':' + textForGemini.slice(0, 10000));
          const cached = await VaultService.getLlmCache<any>(cacheKey);
          if (cached) {
            analysis = cached;
          } else {
            analysis = await GeminiService.analyzeDocument(doc.title, textForGemini.slice(0, 32000), doc.pagePreviews);
            await VaultService.saveLlmCache(cacheKey, analysis);
            setApiCallsSession(incrementApiCallsSession());
          }
        }
      }
      const { signalKeys: runAiSignalKeys, locationKeys: runAiLocKeys, timelineKeys: runAiTimeKeys } =
        suppressionSetsFromDoc(doc);
      const entitiesFiltered = filterEntitiesWithSuppressions(analysis.entities || [], runAiSignalKeys);
      const locationsFiltered = filterLocationsWithSuppressions(analysis.locations || [], runAiLocKeys);
      const timeline = filterTimelineWithSuppressions(
        (analysis.timeline || []).map((e: any, i: number) => ({
          id: e.id || `ai-${Date.now()}-${i}`,
          date: e.date || '',
          event: e.event || '',
          isAiGenerated: true
        })),
        runAiTimeKeys
      );
      const registry = await VaultService.getEntityRegistry();
      const pinnedSkip = new Set(Object.keys(registry));
      const merged = mergeEntitiesIntoManualSignals(doc.manualSignals || [], entitiesFiltered, {
        skipIfPinnedKey: pinnedSkip,
        suppressEntityKeys: runAiSignalKeys,
      });
      const manualSignals = applyEntityRegistryToSignals(merged, registry);
      const detectedAuthor = typeof analysis.author === 'string' && analysis.author.trim() ? analysis.author.trim() : undefined;
      const detectedPublisher = typeof analysis.publisher === 'string' && analysis.publisher.trim() ? analysis.publisher.trim() : undefined;
      const updated: DocumentData = {
        ...doc,
        status: 'complete',
        hasAiAnalysis: true,
        title: analysis.suggested_title || doc.title,
        textContent: analysis.full_ocr_text ?? doc.textContent,
        aiContext: analysis.ai_context ?? '',
        docCategory: analysis.doc_type || 'Forensic Unit',
        entities: entitiesFiltered,
        locations: locationsFiltered,
        timeline,
        hotWords: analysis.hotWords || [],
        manualSignals,
        author: detectedAuthor ?? doc.author,
        publisher: detectedPublisher ?? doc.publisher,
        authorAutoDetected: detectedAuthor ? true : doc.authorAutoDetected,
        publisherAutoDetected: detectedPublisher ? true : doc.publisherAutoDetected,
      };
      await handleUpdateDoc(updated);
      if (autoGraphEnabled) {
        const docs = documentsRef.current.map(d => d.id === doc.id ? updated : d);
        let nextSerialized = buildGraph(docs, wikisRef.current, graphSerializedRef.current);
        if (provider === 'lmstudio' && updated.textContent) {
          try {
            const relations = await extractRelationsFromDocumentLmStudio(updated.title, updated.textContent);
            if (relations.length > 0) {
              const g = deserializeGraph(nextSerialized);
              if (g) {
                addFromAiRelations(g, relations, doc.id);
                nextSerialized = serializeGraph(g);
              }
            }
          } catch (_) { /* non-fatal */ }
        }
        setGraphSerialized(nextSerialized);
      }
      setRunAiProgress(100);
      setStatusMessage('Run AI complete');
      setTimeout(() => setStatusMessage(''), 3000);
      scheduleRagEmbedRef.current?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const lower = message.toLowerCase();
      const isNetwork = /failed to fetch|network error|load failed|connection refused/i.test(message) || (err instanceof TypeError && message.includes('fetch'));
      let hint = 'Run AI failed';
      if (provider === 'gemini') {
        if (lower.includes('api key') || lower.includes('api_key') || lower.includes('api key not set')) {
          hint = 'Run AI failed: Set GEMINI_API_KEY in .env and restart dev server.';
        } else {
          hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : hint;
        }
      } else if (provider === 'ollama') {
        if (isNetwork || lower.includes('ollama')) {
          hint = 'Run AI failed: Ollama not reachable. Run: ollama serve';
        } else {
          hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : hint;
        }
      } else if (provider === 'lmstudio') {
        if (lower.includes('api url') || lower.includes('not set') || isNetwork) {
          hint = 'Run AI failed: LM Studio not reachable. Check URL in Settings and start Local Server.';
        } else {
          hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : hint;
        }
      } else {
        hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : hint;
      }
      setDocuments(prev => prev.map(d => d.id === doc.id ? { ...d, status: 'error' } : d));
      setStatusMessage(hint);
      addSystemIssue(hint);
      setTimeout(() => setStatusMessage(''), 10000);
      console.error('Run AI failed:', err);
    } finally {
      clearInterval(progressInterval);
      setRunAiRunningDocId(null);
      setRunAiProgress(0);
    }
  }, [handleUpdateDoc, addSystemIssue, autoGraphEnabled, ragEnabled, maxRagChunks, minimizeApiCalls]);

  const handleDeepScanRef = useRef(handleDeepScan);
  handleDeepScanRef.current = handleDeepScan;
  const handleRunAiScanRef = useRef(handleRunAiScan);
  handleRunAiScanRef.current = handleRunAiScan;

  const handleFullPipeline = useCallback((doc: DocumentData) => {
    if (doc.status !== 'complete') {
      pendingNeuralLinkDocIdRef.current = doc.id;
      runAiAfterNlpDocIdRef.current = doc.id;
      runOcr(doc.id);
    } else if (!doc.hasAiAnalysis) {
      runAiAfterNlpDocIdRef.current = doc.id;
      handleDeepScan(doc);
    } else {
      runAiAfterNlpDocIdRef.current = doc.id;
      handleDeepScan(doc);
    }
  }, [runOcr, handleDeepScan]);

  const handleNeuralLink = useCallback((doc: DocumentData) => {
    if (doc.hasAiAnalysis) return;
    if (doc.status !== 'complete') {
      pendingNeuralLinkDocIdRef.current = doc.id;
      runOcr(doc.id);
    } else {
      handleDeepScan(doc);
    }
  }, [runOcr, handleDeepScan]);

  const handleLibraryOpenDoc = useCallback((doc: DocumentData) => {
    const latest = documentsRef.current.find(d => d.id === doc.id) ?? doc;
    setSelectedDoc(latest);
    setActiveTab(ProjectTab.READER);
  }, []);

  const handleLibraryExportVault = useCallback(() => {
    VaultService.exportVault().then(data => {
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nexus-export.json`;
      link.click();
    });
  }, []);

  const triggerFileInput = useCallback(() => fileInputRef.current?.click(), []);
  const triggerFolderInput = useCallback(() => folderInputRef.current?.click(), []);
  const triggerImportInput = useCallback(() => importInputRef.current?.click(), []);
  const noopLibrary = useCallback(() => {}, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    setStatusMessage("Mapping Forensic Structure...");
    setMappingProgress(0);
    try {
      const fileList = Array.from(files) as File[];
      const allPdfFiles = fileList.filter(f => f.name.toLowerCase().endsWith('.pdf'));
      setMappingProgress(10);
      const existingKeys = new Set(
        documents.map((d) => {
          const name = d.title.replace(/\\/g, "/").split("/").pop() || d.title;
          return `${name.toLowerCase()}|${d.size}`;
        })
      );
      const pdfFiles = allPdfFiles.filter((f) => {
        const name = (f as any).webkitRelativePath ? String((f as any).webkitRelativePath).replace(/\\/g, "/").split("/").pop() : f.name;
        const sizeStr = `${(f.size / 1024 / 1024).toFixed(2)} MB`;
        const key = `${(name || "").toLowerCase()}|${sizeStr}`;
        return !existingKeys.has(key);
      });
      setMappingProgress(15);
      const skippedCount = allPdfFiles.length - pdfFiles.length;
      if (skippedCount > 0 && pdfFiles.length === 0) {
        setUploading(false);
        setStatusMessage("");
        setMappingProgress(0);
        if (e.target) e.target.value = "";
        alert(`All ${skippedCount} file(s) are already in the vault (duplicates skipped).`);
        return;
      }

      const nowStr = new Date().toLocaleDateString();

      const newDocs: DocumentData[] = pdfFiles.map((file, index) => {
        const id = `doc-${Date.now()}-${index}-${Math.random().toString(36).substr(2, 5)}`;
        fileCacheRef.current.set(id, file);
        const displayTitle = (file as any).webkitRelativePath || file.name;
        return {
          id, title: displayTitle, date: nowStr, size: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
          type: 'application/pdf', status: 'pending', hasAiAnalysis: false,
          aiContext: 'Awaiting Deep Link...', manualContext: '', textContent: '',
          manualSummary: '', pagePreviews: [], entities: [], locations: [], timeline: [],
          hotWords: [], manualSignals: [], infoFound: [], manualFacts: [],
          investigationPriority: 'Routine', verdictSlant: 'Neutral', docBias: 'None',
          docCategory: 'Pending Ingestion'
        };
      });
      setMappingProgress(25);
      setStatusMessage("Mapping Forensic Structure... (preparing units)");

      await VaultService.saveDocumentsBatch(newDocs).catch(() => {});
      setMappingProgress(35);
      const total = newDocs.length;
      for (let i = 0; i < newDocs.length; i++) {
        const d = newDocs[i];
        const file = fileCacheRef.current.get(d.id);
        if (file) {
          try {
            await VaultService.savePdfFile(d.id, file);
          } catch {
            console.warn("Could not persist PDF for", d.title);
          }
        }
        setMappingProgress(35 + Math.round(((i + 1) / total) * 55));
        setStatusMessage(`Mapping Forensic Structure... (${i + 1} / ${total} units)`);
      }
      setMappingProgress(92);
      setStatusMessage("Mapping Forensic Structure... (finalizing)");
      const totalAfter = documents.length + newDocs.length;
      setDocuments(prev => {
        const next = [...newDocs, ...prev];
        localStorage.setItem('nexus_vault_mirror_doc_count', next.length.toString());
        return next;
      });
      setMappingProgress(100);
      if (skippedCount > 0) {
        setStatusMessage(`Added ${newDocs.length} file(s). ${skippedCount} duplicate(s) skipped. Total: ${totalAfter} units.`);
      } else {
        setStatusMessage(`Added ${newDocs.length} file(s). Total: ${totalAfter} units.`);
      }
      setTimeout(() => setStatusMessage(""), 5000);
    } catch (err) {
      console.error("Upload Failure:", err);
      alert("Nexus Vault error during batch ingestion.");
    } finally {
      setUploading(false);
      setMappingProgress(0);
      if (e.target) e.target.value = "";
    }
  };

  const handleClearVault = useCallback(async () => {
    if (!window.confirm("Clear the entire vault? All documents, PDFs, case logic, canvas, wikis, and bounties will be permanently removed. This cannot be undone.")) return;
    try {
      await VaultService.clearVault();
      fileCacheRef.current.clear();
      processingQueueRef.current = [];
      setDocuments([]);
      setSelectedDoc(null);
      setCanvasNodes([]);
      setCanvasLinks([]);
      setCaseLogic({ hypothesis: "Initial forensic sweep active.", aiHypothesis: "", facts: [], actors: [] });
      setBounties([]);
      setWikis([]);
      window.location.reload();
    } catch (err) {
      console.error("Vault clear failed:", err);
      alert("Failed to clear vault. Try again.");
    }
  }, []);

  const getTabIcon = (tab: ProjectTab) => {
    switch(tab) {
      case ProjectTab.LIBRARY: return <Database size={20} />;
      case ProjectTab.KNOWLEDGE_GRAPH: return <Network size={20} />;
      case ProjectTab.ANALYSIS: return <Zap size={20} />;
      case ProjectTab.READER: return <BookOpen size={20} />;
      case ProjectTab.WEB_RESEARCH: return <Search size={20} />;
      case ProjectTab.CASE_LOGIC: return <Landmark size={20} />;
      case ProjectTab.WIKIS: return <Users size={20} />;
      case ProjectTab.PUBLIC_MARKET: return <ShoppingBag size={20} />;
      case ProjectTab.ANALYTICS: return <Activity size={20} />;
      case ProjectTab.LOCATIONS: return <Globe size={20} />;
      case ProjectTab.TIMELINE: return <History size={20} />;
      case ProjectTab.CANVAS: return <Brain size={20} />;
      case ProjectTab.SETTINGS: return <Settings size={20} />;
      default: return <Settings size={20} />;
    }
  };

  if (bootError) {
    return (
      <div className="fixed inset-0 bg-slate-950 flex flex-col items-center justify-center p-12 z-[9999] text-center">
         <ShieldAlert size={64} className="text-rose-500 mb-8" />
         <h1 className="text-2xl font-black text-white uppercase tracking-widest mb-4">Registry Lock Active</h1>
         <p className="text-slate-400 max-w-md text-sm leading-relaxed mb-8">{bootError}</p>
         <button onClick={() => window.location.reload()} className="px-8 py-3 bg-indigo-600 text-white rounded-xl font-black uppercase tracking-widest text-xs">Re-Attempt Handshake</button>
      </div>
    );
  }

  if (!isSystemReady) {
    return (
      <div className="fixed inset-0 bg-slate-950 flex flex-col items-center justify-center p-6 z-[9999]">
         <div className="max-w-md w-full text-center space-y-12">
            <div className="relative">
               <Brain size={48} className="text-indigo-500 mx-auto animate-pulse" />
               <div className="absolute inset-0 bg-indigo-500/20 blur-2xl animate-pulse"></div>
            </div>
            <h1 className="text-xl font-black text-white uppercase tracking-[0.3em]">Restoring Neural Link</h1>
         </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-row min-h-screen w-full overflow-hidden min-w-[960px] ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'}`}>
      
      {uploading && (
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-xl flex items-center justify-center p-6">
           <div className="flex flex-col items-center gap-6 w-full max-w-md">
              <Loader2 size={48} className="animate-spin text-indigo-500 flex-shrink-0" />
              <p className="text-sm font-black uppercase text-white tracking-widest text-center">{statusMessage}</p>
              <div className="w-full space-y-2">
                 <div className="h-3 w-full rounded-full bg-slate-700 overflow-hidden">
                    <div
                       className="h-full bg-indigo-500 transition-all duration-300 ease-out rounded-full"
                       style={{ width: `${Math.min(100, Math.max(0, mappingProgress))}%` }}
                    />
                 </div>
                 <p className="text-[10px] font-black uppercase text-indigo-300 tracking-widest text-center">{mappingProgress}%</p>
              </div>
           </div>
        </div>
      )}

      {statusMessage && !uploading && (
        <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-[9998] px-6 py-3 rounded-xl text-white text-sm font-black uppercase tracking-widest shadow-xl border ${statusMessage.toLowerCase().includes('failed') ? 'bg-rose-600 border-rose-400/30' : 'bg-emerald-600 border-emerald-400/30'}`}>
          {statusMessage}
        </div>
      )}

      {otherTabDetected && sessionStorage.getItem('nexus_dismiss_other_tab') !== 'true' && (
        <div className={`fixed top-0 left-0 right-0 z-[9997] px-4 py-2 flex items-center justify-between gap-4 ${isDarkMode ? 'bg-amber-900/90 text-amber-100 border-b border-amber-600/50' : 'bg-amber-100 text-amber-900 border-b border-amber-400'}`}>
          <span className="text-xs font-bold">
            Another tab is running DocuMind Nexus at this address. Using one tab avoids connection issues (e.g. LM Studio) and keeps data in sync.
          </span>
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('nexus_dismiss_other_tab', 'true'); setOtherTabDetected(false); }}
            className="flex-shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-black uppercase"
          >
            Use this tab anyway
          </button>
        </div>
      )}

      <input type="file" ref={fileInputRef} onChange={handleUpload} multiple accept=".pdf" className="hidden" />
      <input 
        type="file" 
        ref={folderInputRef} 
        onChange={handleUpload} 
        multiple 
        {...({ webkitdirectory: "", directory: "" } as any)} 
        className="hidden" 
      />
      <input type="file" ref={importInputRef} onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsSaving(true);
        const text = await file.text();
        await VaultService.importVault(text);
        window.location.reload();
      }} accept=".json" className="hidden" />
      <input
        type="file"
        ref={ocrReuploadInputRef}
        accept=".pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const docId = ocrReuploadDocIdRef.current;
          if (!file || !docId) return;
          ocrReuploadDocIdRef.current = null;
          fileCacheRef.current.set(docId, file);
          VaultService.savePdfFile(docId, file).catch(() => {});
          processSingleDocRef.current(docId);
          e.target.value = '';
        }}
      />

      {/* Desktop sidebar - always visible */}
      <nav className={`flex-shrink-0 w-64 h-screen flex flex-col border-r py-6 transition-colors z-[100] ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
        <div className="flex flex-col items-start gap-3 mb-8 px-5">
           <div className="flex items-center gap-3">
              <div className="p-2.5 bg-indigo-600 rounded-xl shadow-lg text-white"><Brain size={22} /></div>
              <h1 className="text-lg font-black tracking-tight text-indigo-600">NEXUS<span className={isDarkMode ? 'text-white' : 'text-slate-900'}>VAULT</span></h1>
           </div>
           <div className="flex items-center gap-2 mt-2 px-3 py-1.5 bg-amber-500/10 border border-amber-500/20 rounded-full">
              <Crown size={12} className="text-amber-500" />
              <span className="text-[10px] font-black uppercase text-amber-500 tracking-widest">Premium Tier</span>
           </div>
        </div>

        <div className="flex-1 flex flex-col items-stretch overflow-y-auto scrollbar-hide px-3 space-y-1">
           {Object.values(ProjectTab).map((tab) => (
             <button
               key={tab}
               onClick={() => setActiveTab(tab)}
               className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-left transition-all ${
                 activeTab === tab 
                   ? 'bg-indigo-600 text-white shadow-md' 
                   : isDarkMode 
                     ? 'text-slate-500 hover:bg-slate-800 hover:text-slate-200' 
                     : 'text-slate-600 hover:bg-indigo-50 hover:text-slate-900'
               }`}
             >
               {getTabIcon(tab)}
               <span className="text-xs font-semibold uppercase tracking-wide">{tab.replace(/_/g, ' ')}</span>
             </button>
           ))}
        </div>

        <div className="mt-auto px-4 pt-4 border-t dark:border-slate-800">
           <button onClick={() => setIsDarkMode(!isDarkMode)} className={`w-full flex items-center justify-center gap-2 p-3 rounded-xl border transition-all ${isDarkMode ? 'bg-slate-800 border-slate-700 text-amber-400 hover:bg-slate-700' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50 shadow-sm'}`}>
             {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
             <span className="text-xs font-semibold">{isDarkMode ? 'Light mode' : 'Dark mode'}</span>
           </button>
        </div>
      </nav>

      <main className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="h-14 border-b flex items-center justify-between px-6 flex-shrink-0 dark:border-slate-800 z-50">
           <div className="flex items-center gap-4 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{activeTab.replace(/_/g, ' ')}</span>
              {selectedDoc && (
                <div className="flex items-center gap-2 px-3 py-1.5 bg-indigo-500/10 rounded-lg text-indigo-500 min-w-0 border border-indigo-500/20">
                  <FileText size={14} className="flex-shrink-0" />
                  <span className="text-sm font-semibold truncate max-w-[320px]">{selectedDoc.title}</span>
                </div>
              )}
           </div>
           <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 text-emerald-500 rounded-lg text-xs font-semibold uppercase border border-emerald-500/20">
                <RefreshCw size={12} className={isSaving ? "animate-spin" : ""} /> {isHydratedRef.current ? 'Registry OK' : 'Hydrating...'}
              </div>
              <button onClick={() => setIsDarkMode(!isDarkMode)} className="p-2 rounded-lg border dark:border-slate-800 hover:bg-slate-800">
                {isDarkMode ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} className="text-slate-400" />}
              </button>
           </div>
        </header>

        <div className="flex-1 flex flex-col min-h-0 relative overflow-hidden">
          {activeTab === ProjectTab.KNOWLEDGE_GRAPH && (
            <KgLibraryView
              isDarkMode={isDarkMode}
              onImportToCanvas={importKgLibraryToCanvas}
              onOpenSettings={() => setActiveTab(ProjectTab.SETTINGS)}
            />
          )}
          {activeTab === ProjectTab.LIBRARY && (
            <LibraryView 
              documents={documents} 
              onSelect={handleLibraryOpenDoc}
              onRead={handleLibraryOpenDoc}
              onUpload={triggerFileInput}
              onFolderUpload={triggerFolderInput}
              onRestore={noopLibrary}
              onExport={handleLibraryExportVault}
              onExportCSV={noopLibrary}
              onImport={triggerImportInput}
              onUpdateDoc={handleUpdateDoc} 
              onInitialize={runOcr} 
              onDeepScan={handleDeepScan}
              onNeuralLink={handleNeuralLink}
              onRunAiScan={handleRunAiScan}
              onFullPipeline={handleFullPipeline}
              onBatchProcess={handleBatchProcess}
              uploading={uploading} 
              nlpRunningDocId={nlpRunningDocId}
              runAiRunningDocId={runAiRunningDocId}
              runAiProgress={runAiProgress}
              isDarkMode={isDarkMode} 
              vaultDetected={documents.length > 0} 
              suppressedCount={0}
              libraryScrollTopRef={libraryScrollTopRef}
            />
          )}
          {activeTab === ProjectTab.READER && (
            <ReaderView
              doc={selectedDoc ? (documents.find(d => d.id === selectedDoc.id) ?? selectedDoc) : null}
              onBack={() => setActiveTab(ProjectTab.LIBRARY)}
              onUpdateDoc={handleUpdateDoc}
              onRunOcr={runOcr}
              onDeepScan={handleDeepScan}
              onFullPipeline={handleFullPipeline}
              nlpRunningDocId={nlpRunningDocId}
              runAiRunningDocId={runAiRunningDocId}
              runAiProgress={runAiProgress}
              isDarkMode={isDarkMode}
              setWikis={setWikis}
              wikis={wikis}
              maxTranslationChunkSize={maxTranslationChunkSize}
            />
          )}
          {activeTab === ProjectTab.ANALYSIS && (
            <AnalysisDashboard
              doc={selectedDoc}
              allDocs={documents}
              onSelectDoc={setSelectedDoc}
              onUpdateDoc={handleUpdateDoc}
              onInitialize={runOcr}
              onDeepScan={handleDeepScan}
              isDarkMode={isDarkMode}
              ragChunks={ragChunks}
            />
          )}
          {activeTab === ProjectTab.WEB_RESEARCH && <WebResearchView isDarkMode={isDarkMode} />}
          {activeTab === ProjectTab.CASE_LOGIC && <CaseLogicView logic={caseLogic} setLogic={setCaseLogic} documents={documents} canvasNodes={canvasNodes} canvasLinks={canvasLinks} ragChunks={ragChunks} setRagChunks={setRagChunks} isDarkMode={isDarkMode} ragEnabled={ragEnabled} maxRagChunks={maxRagChunks} minimizeApiCalls={minimizeApiCalls} />}
          {activeTab === ProjectTab.PUBLIC_MARKET && <PublicMarketplace bounties={bounties} setBounties={setBounties} isDarkMode={isDarkMode} documents={documents} />}
          {activeTab === ProjectTab.WIKIS && <IntelligenceWiki wikis={wikis} setWikis={setWikis} documents={documents} isDarkMode={isDarkMode} ragEnabled={ragEnabled} maxRagChunks={maxRagChunks} minimizeApiCalls={minimizeApiCalls} />}
          {activeTab === ProjectTab.ANALYTICS && <AnalyticsView documents={documents} wikis={wikis} isDarkMode={isDarkMode} onUpdateDoc={handleUpdateDoc} />}
          {activeTab === ProjectTab.LOCATIONS && <LocationsView documents={documents} isDarkMode={isDarkMode} />}
          {activeTab === ProjectTab.TIMELINE && <TimelineView documents={documents} onUpdateDoc={handleUpdateDoc} isDarkMode={isDarkMode} />}
          {activeTab === ProjectTab.CANVAS && <ForensicCanvas documents={documents} nodes={canvasNodes} setNodes={setCanvasNodes} links={canvasLinks} setLinks={setCanvasLinks} isDarkMode={isDarkMode} graphSerialized={graphSerialized} onGraphChange={setGraphSerialized} wikis={wikis} onBuildGraph={() => { const next = buildGraph(documentsRef.current, wikisRef.current, graphSerializedRef.current); setGraphSerialized(next); }} autoGraphEnabled={autoGraphEnabled} />}
          {activeTab === ProjectTab.SETTINGS && <SettingsView onExport={() => {}} onImport={() => importInputRef.current?.click()} onClearVault={handleClearVault} onSelectKey={() => window.aistudio?.openSelectKey().then(checkKeyStatus)} hasApiKey={hasApiKey} isDarkMode={isDarkMode} toggleDarkMode={() => setIsDarkMode(!isDarkMode)} onForceMirrorSync={bootSystem} systemIssues={systemIssues} onClearSystemIssues={() => setSystemIssues([])} autoGraphEnabled={autoGraphEnabled} setAutoGraphEnabled={setAutoGraphEnabled} ragEnabled={ragEnabled} setRagEnabled={setRagEnabled} maxRagChunks={maxRagChunks} setMaxRagChunks={setMaxRagChunks} onReEmbedVault={handleReEmbedVault} onRagDebugQuery={async (q) => retrieve(q, maxRagChunks)} autoTranslateTagalog={autoTranslateTagalog} setAutoTranslateTagalog={setAutoTranslateTagalog} showTranslationProgress={showTranslationProgress} setShowTranslationProgress={setShowTranslationProgress} maxTranslationChunkSize={maxTranslationChunkSize} setMaxTranslationChunkSize={setMaxTranslationChunkSize} minimizeApiCalls={minimizeApiCalls} setMinimizeApiCalls={setMinimizeApiCalls} deepAiScanEnabled={deepAiScanEnabled} setDeepAiScanEnabled={setDeepAiScan} apiCallsSession={apiCallsSession} onResetApiCallsSession={() => { resetApiCallsSession(); setApiCallsSession(0); }} onPushVaultToNeo4j={pushVaultToNeo4j} autoNeo4jSync={autoNeo4jSync} setAutoNeo4jSync={setAutoNeo4jSync} />}
        </div>
      </main>
    </div>
  );
};

export default App;

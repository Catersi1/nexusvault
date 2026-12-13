import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ProjectTab,
  type BountyQuestion,
  type CanvasLink,
  type CanvasNode,
  type CaseLogic,
  type DocumentData,
  type EntityRegistry,
  type ForensicWiki,
  type RagChunk,
} from '../types';
import { VaultService } from '../services/vaultService';
import type { SerializedGraphState } from '../services/GraphService';
import {
  neo4jBridgeHealth,
  neo4jBridgeSyncNexusVault,
  resolveNeo4jBridgeUrlForFetch,
  writeNeo4jHealthSnapshot,
} from '../services/neo4jBridgeService';
import { buildNexusVaultNeo4jPayload } from '../services/nexusNeo4jVaultPayload';
import {
  getApiCallsSession,
  getMinimizeApiCalls,
  setMinimizeApiCalls as persistMinimizeApi,
} from '../utils/llmCacheUtils';
import { recoverStaleProcessingDoc } from '../pipeline/normalizeDocument';
import { migrateLlmProviderDefault } from '../services/ollamaService';
import { planDocumentSync, signatureMap } from '../services/documentSync';
import { migrateVaultGraph } from '../services/graphStore/migrateVaultGraph';
import type { KgLibraryCanvasPayload } from '../components/KgLibraryView';

/**
 * IndexedDB hydration, debounced vault writes, unload backup, and optional Neo4j push.
 * Schema and store names stay in VaultService; this hook only calls it.
 */
export function useVaultSession() {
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
    actors: [],
    notes: '',
  });

  const [bounties, setBounties] = useState<BountyQuestion[]>([]);
  const [wikis, setWikis] = useState<ForensicWiki[]>([]);
  const [ragChunks, setRagChunks] = useState<RagChunk[]>([]);

  const [otherTabDetected, setOtherTabDetected] = useState(false);
  const [systemIssues, setSystemIssues] = useState<{ id: string; message: string; at: number }[]>([]);

  const addSystemIssue = useCallback((message: string) => {
    if (!message?.trim()) return;
    setSystemIssues(prev => {
      const next = [{ id: `issue-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, message: message.trim(), at: Date.now() }, ...prev];
      return next.slice(0, 30);
    });
  }, []);

  const documentsRef = useRef<DocumentData[]>(documents);
  const graphSerializedRef = useRef<SerializedGraphState | null>(graphSerialized);
  const wikisRef = useRef<ForensicWiki[]>(wikis);
  const isHydratedRef = useRef(false);
  const fileCacheRef = useRef<Map<string, File>>(new Map());
  const processingQueueRef = useRef<string[]>([]);
  const isSyncingRef = useRef(false);
  const persistedDocKeysRef = useRef<Map<string, string>>(new Map());
  const unloadBackupRef = useRef({ documents, caseLogic, canvasNodes, canvasLinks, bounties, wikis, ragChunks, graphSerialized });
  documentsRef.current = documents;
  graphSerializedRef.current = graphSerialized;
  wikisRef.current = wikis;
  unloadBackupRef.current = { documents, caseLogic, canvasNodes, canvasLinks, bounties, wikis, ragChunks, graphSerialized };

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

  const checkKeyStatus = useCallback(async () => {
    try {
      const selected = await window.aistudio?.hasSelectedApiKey();
      setHasApiKey(!!selected);
    } catch (e) {
      setHasApiKey(false);
    }
  }, []);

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
      const migrated = migrateVaultGraph(docsToUse, cachedGraph, cachedWikis || []);
      if (migrated.created && migrated.snapshot.nodes.length > 0) {
        setGraphSerialized(migrated.serialized);
        await VaultService.saveProjectState('graph', migrated.serialized);
      } else if (cachedGraph) {
        setGraphSerialized(cachedGraph);
      }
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

      const hasExistingVault = docsToUse.length > 0 || !!cachedLogic || !!cachedWikis || !!cachedCanvas || !!(cachedBounties && cachedBounties.length);
      migrateLlmProviderDefault(hasExistingVault);

      // Mark as hydrated only AFTER all state updates have potentially fired
      persistedDocKeysRef.current = signatureMap(docsToUse);
      isHydratedRef.current = true;
      setIsSystemReady(true);
      setBootError(null);
    } catch (e: any) {
      console.error("FATAL BOOT FAILURE:", e);
      setBootError(e?.message || "Nexus Registry Handshake Failed.");
    }
  }, [checkKeyStatus]);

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
          (async () => {
            const plan = planDocumentSync(persistedDocKeysRef.current, documents);
            if (plan.upserts.length === 0 && plan.deleteIds.length === 0) return;
            await VaultService.saveDocumentChanges(plan.upserts, plan.deleteIds, documents.length);
            persistedDocKeysRef.current = signatureMap(documents);
          })(),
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

  // Registry is loaded on boot so the same setState still runs; readers fetch it from VaultService.
  void entityRegistry;

  return {
    activeTab,
    setActiveTab,
    documents,
    setDocuments,
    selectedDoc,
    setSelectedDoc,
    hasApiKey,
    uploading,
    setUploading,
    isSystemReady,
    isSaving,
    setIsSaving,
    isDarkMode,
    setIsDarkMode,
    bootError,
    canvasNodes,
    setCanvasNodes,
    canvasLinks,
    setCanvasLinks,
    graphSerialized,
    setGraphSerialized,
    autoGraphEnabled,
    setAutoGraphEnabled,
    ragEnabled,
    setRagEnabled,
    maxRagChunks,
    setMaxRagChunks,
    autoTranslateTagalog,
    setAutoTranslateTagalog,
    showTranslationProgress,
    setShowTranslationProgress,
    maxTranslationChunkSize,
    setMaxTranslationChunkSize,
    minimizeApiCalls,
    setMinimizeApiCalls,
    deepAiScanEnabled,
    setDeepAiScan,
    autoNeo4jSync,
    setAutoNeo4jSync,
    apiCallsSession,
    setApiCallsSession,
    caseLogic,
    setCaseLogic,
    bounties,
    setBounties,
    wikis,
    setWikis,
    ragChunks,
    setRagChunks,
    otherTabDetected,
    setOtherTabDetected,
    systemIssues,
    setSystemIssues,
    addSystemIssue,
    documentsRef,
    graphSerializedRef,
    wikisRef,
    isHydratedRef,
    fileCacheRef,
    processingQueueRef,
    importKgLibraryToCanvas,
    pushVaultToNeo4j,
    checkKeyStatus,
    bootSystem,
    handleUpdateDoc,
    handleClearVault,
  };
}

export type VaultSession = ReturnType<typeof useVaultSession>;

import { useCallback, useRef, useState, type ChangeEvent } from 'react';
import type { DocumentData } from '../types';
import { GeminiService } from '../services/geminiService';
import { extractEntitiesWithTransformers } from '../services/transformersNerService';
import { getLLMProvider } from '../services/ollamaService';
import { extractRelationsFromDocumentLmStudio } from '../services/lmStudioService';
import { addFromAiRelations, buildGraph, deserializeGraph, serializeGraph } from '../services/GraphService';
import { VaultService } from '../services/vaultService';
import { buildChunksFromVault, embedAndStoreChunks } from '../services/RagService';
import { isTagalogHeuristic, translateTagalogToEnglish } from '../services/TranslationService';
import { incrementApiCallsSession } from '../utils/llmCacheUtils';
import {
  applyEntityRegistryToSignals,
  mergeEntitiesIntoManualSignals,
} from '../utils/entityRegistryUtils';
import {
  entityPairSuppressionKey,
  filterEntitiesWithSuppressions,
  filterLocationsWithSuppressions,
  filterTimelineWithSuppressions,
  suppressionSetsFromDoc,
} from '../utils/reprocessSuppressions';
import { normalizeDocEntities } from '../pipeline/normalizeDocument';
import {
  analyzeDocumentWithActiveProvider,
  formatRunAiFailure,
  preflightAnalysisProvider,
} from '../pipeline/analyzeWithProvider';
import type { VaultSession } from './useVaultSession';

/**
 * OCR, local NLP, and AI analysis for vault documents.
 * Callers still own IndexedDB; this hook updates documents through handleUpdateDoc.
 */
export function useDocumentPipeline(session: VaultSession) {
  const {
    documents,
    setDocuments,
    setUploading,
    addSystemIssue,
    handleUpdateDoc,
    documentsRef,
    fileCacheRef,
    processingQueueRef,
    graphSerializedRef,
    wikisRef,
    autoGraphEnabled,
    ragEnabled,
    maxRagChunks,
    autoTranslateTagalog,
    showTranslationProgress,
    maxTranslationChunkSize,
    minimizeApiCalls,
    deepAiScanEnabled,
    setApiCallsSession,
    setGraphSerialized,
    caseLogic,
  } = session;

  const [statusMessage, setStatusMessage] = useState('');
  const [mappingProgress, setMappingProgress] = useState(0);
  const [nlpRunningDocId, setNlpRunningDocId] = useState<string | null>(null);
  const [runAiRunningDocId, setRunAiRunningDocId] = useState<string | null>(null);
  const [runAiProgress, setRunAiProgress] = useState(0);
  const [activeTaskCount, setActiveTaskCount] = useState(0);

  const activeTaskCountRef = useRef(activeTaskCount);
  activeTaskCountRef.current = activeTaskCount;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const ocrReuploadInputRef = useRef<HTMLInputElement>(null);
  const ocrReuploadDocIdRef = useRef<string | null>(null);
  const pendingNeuralLinkDocIdRef = useRef<string | null>(null);
  const runAiAfterNlpDocIdRef = useRef<string | null>(null);
  const scheduleRagEmbedRef = useRef<(() => void) | null>(null);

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
  }, [handleUpdateDoc, addSystemIssue, documentsRef, fileCacheRef, processingQueueRef, setDocuments]);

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
  }, [documentsRef, processingQueueRef, setUploading]);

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
  }, [caseLogic, addSystemIssue, documentsRef, wikisRef]);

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
  }, [handleUpdateDoc, addSystemIssue, autoGraphEnabled, autoTranslateTagalog, showTranslationProgress, maxTranslationChunkSize, minimizeApiCalls, deepAiScanEnabled, documentsRef, graphSerializedRef, wikisRef, setDocuments, setGraphSerialized]);

  const handleRunAiScan = useCallback(async (doc: DocumentData) => {
    if (doc.status !== 'complete') { alert("Unit must be initialized first."); return; }
    const provider = getLLMProvider();

    const blocked = await preflightAnalysisProvider(provider);
    if (blocked) {
      setStatusMessage(blocked);
      addSystemIssue(blocked);
      setTimeout(() => setStatusMessage(''), 8000);
      return;
    }

    setRunAiRunningDocId(doc.id);
    setRunAiProgress(0);
    const progressInterval = setInterval(() => {
      setRunAiProgress((p) => (p < 85 ? p + 12 : p));
    }, 800);
    try {
      const analysis = await analyzeDocumentWithActiveProvider(doc, provider, {
        ragEnabled,
        maxRagChunks,
        minimizeApiCalls,
        onGeminiApiCall: () => setApiCallsSession(incrementApiCallsSession()),
      });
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
        entities: entitiesFiltered as DocumentData['entities'],
        locations: locationsFiltered as DocumentData['locations'],
        timeline: timeline as DocumentData['timeline'],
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
      const hint = formatRunAiFailure(provider, err);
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
  }, [handleUpdateDoc, addSystemIssue, autoGraphEnabled, ragEnabled, maxRagChunks, minimizeApiCalls, documentsRef, graphSerializedRef, wikisRef, setApiCallsSession, setDocuments, setGraphSerialized]);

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

  const triggerFileInput = useCallback(() => fileInputRef.current?.click(), []);
  const triggerFolderInput = useCallback(() => folderInputRef.current?.click(), []);
  const triggerImportInput = useCallback(() => importInputRef.current?.click(), []);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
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

  const handleOcrReupload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const docId = ocrReuploadDocIdRef.current;
    if (!file || !docId) return;
    ocrReuploadDocIdRef.current = null;
    fileCacheRef.current.set(docId, file);
    VaultService.savePdfFile(docId, file).catch(() => {});
    processSingleDocRef.current(docId);
    e.target.value = '';
  };

  return {
    statusMessage,
    mappingProgress,
    nlpRunningDocId,
    runAiRunningDocId,
    runAiProgress,
    runOcr,
    handleBatchProcess,
    handleReEmbedVault,
    handleDeepScan,
    handleRunAiScan,
    handleFullPipeline,
    handleNeuralLink,
    handleUpload,
    handleOcrReupload,
    triggerFileInput,
    triggerFolderInput,
    triggerImportInput,
    fileInputRef,
    folderInputRef,
    importInputRef,
    ocrReuploadInputRef,
  };
}

export type DocumentPipeline = ReturnType<typeof useDocumentPipeline>;

import { useEffect, useRef, useState } from 'react';
import React from 'react';
import type { DocumentData, ManualSignal, InformationBit, InfoBitType, PoliticalLean, ForensicWiki, TimelineEvent, EntityRegistry } from '../types';
import { GeminiService } from '../services/geminiService';
import { extractStructuredData, isWebGPUAvailable, type ExtractedStructuredData, type InitProgressReport } from '../services/llmService';
import { translateTagalogToEnglish } from '../services/TranslationService';
import { VaultService } from '../services/vaultService';
import { normalizeRegistryKey } from '../utils/entityRegistryUtils';
import {
  suppressionsAfterRemovingExtractedLocation,
  suppressionsAfterRemovingSignal,
  suppressionsAfterRemovingTaggedLocation,
  suppressionsAfterRemovingTimelineEvent,
} from '../utils/reprocessSuppressions';
import { LEAN_MARKER_CLASS } from '../components/reader/readerConstants';

interface Props {
  doc: DocumentData | null;
  onBack: () => void;
  onUpdateDoc: (doc: DocumentData) => void;
  onRunOcr?: (docId: string) => void;
  /** Optional: re-run Deep Scan / NLP on a cleaned document. */
  onDeepScan?: (doc: DocumentData) => Promise<void>;
  /** Same as Library “Process”: OCR if needed, then NLP → optional Run AI. */
  onFullPipeline?: (doc: DocumentData) => void;
  nlpRunningDocId?: string | null;
  runAiRunningDocId?: string | null;
  runAiProgress?: number;
  isDarkMode: boolean;
  wikis: ForensicWiki[];
  setWikis: React.Dispatch<React.SetStateAction<ForensicWiki[]>>;
  maxTranslationChunkSize?: number;
}

export function useReaderSession(input: Props) {
  const {
    doc,
    onBack,
    onUpdateDoc,
    onRunOcr,
    onDeepScan,
    onFullPipeline,
    nlpRunningDocId,
    runAiRunningDocId,
    runAiProgress,
    isDarkMode,
    wikis,
    setWikis,
    maxTranslationChunkSize = 2500,
  } = input;
  const [viewMode, setViewMode] = useState<'source' | 'transcript'>('transcript');
  const [sidebarMode, setSidebarMode] = useState<'pages' | 'signals' | 'intel' | 'events' | 'locations'>('pages');
  const [showSidebar, setShowSidebar] = useState(false);
  const [showTranslated, setShowTranslated] = useState(false);
  const [sideBySideTranslation, setSideBySideTranslation] = useState(false);
  const [translatingDoc, setTranslatingDoc] = useState(false);
  const [translationProgress, setTranslationProgress] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Form States
  const [newEvent, setNewEvent] = useState({ event: '', date: '' });
  const [newSignal, setNewSignal] = useState({
    value: '',
    category: 'Person' as ManualSignal['category'],
    bias: 'Neutral',
    politicalBias: 'None' as PoliticalLean,
    trustScore: 50,
    forensicRole: '',
  });
  const [newBit, setNewBit] = useState({ text: '', type: 'Insight' as InfoBitType });
  const [editingSignalId, setEditingSignalId] = useState<string | null>(null);
  const [editSignalDraft, setEditSignalDraft] = useState<{ value: string; category: ManualSignal['category']; forensicRole: string }>({ value: '', category: 'Person', forensicRole: '' });
  const [docZoom, setDocZoom] = useState(100); // 75–300
  const [offlineLlmLoading, setOfflineLlmLoading] = useState(false);
  const [offlineLlmProgress, setOfflineLlmProgress] = useState<InitProgressReport | null>(null);
  const [offlineLlmResult, setOfflineLlmResult] = useState<ExtractedStructuredData | null>(null);
  const [webGpuAvailable, setWebGpuAvailable] = useState<boolean | null>(null);
  const [cleanupFeedback, setCleanupFeedback] = useState<string | null>(null);
  const [nonEntityPreview, setNonEntityPreview] = useState<ManualSignal[] | null>(null);
  const [pinningGlobal, setPinningGlobal] = useState<string | null>(null);
  const [entityRegistry, setEntityRegistry] = useState<EntityRegistry>({});
  const [editingOcrText, setEditingOcrText] = useState(false);
  const [editedOcrText, setEditedOcrText] = useState<string | null>(null);
  const [savingOcrEdits, setSavingOcrEdits] = useState(false);
  const [newLocationName, setNewLocationName] = useState('');
  const [editingLockedPublisher, setEditingLockedPublisher] = useState(false);
  const [editingLockedAuthor, setEditingLockedAuthor] = useState(false);
  const [isDraggingPdf, setIsDraggingPdf] = useState(false);
  const pdfDragRef = useRef<{ active: boolean; startX: number; startY: number; scrollLeft: number; scrollTop: number }>({
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });

  useEffect(() => { setEditingSignalId(null); }, [doc?.id]);
  useEffect(() => {
    isWebGPUAvailable().then(setWebGpuAvailable);
  }, []);
  useEffect(() => {
    let cancelled = false;
    VaultService.getEntityRegistry()
      .then((registry) => {
        if (!cancelled) setEntityRegistry(registry ?? {});
      })
      .catch(() => {
        if (!cancelled) setEntityRegistry({});
      });
    return () => {
      cancelled = true;
    };
  }, [doc?.id]);

  const zoomIn = () => setDocZoom(z => Math.min(300, z + 25));
  const zoomOut = () => setDocZoom(z => Math.max(75, z - 25));
  const zoomReset = () => setDocZoom(100);

  useEffect(() => {
    if (!doc) return;
    // Reset OCR edit buffer when document changes
    setEditingOcrText(false);
    setEditedOcrText(null);
    setSavingOcrEdits(false);
    setEditingLockedPublisher(false);
    setEditingLockedAuthor(false);
  }, [doc?.id]);
  const scrollToPage = (index: number) => {
    const elId = viewMode === 'transcript' ? `page-marker-${index + 1}` : `page-image-${index + 1}`;
    const el = document.getElementById(elId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setShowSidebar(false);
  };

  const startPdfDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (viewMode !== 'source' || e.button !== 0 || !scrollContainerRef.current) return;
    pdfDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollContainerRef.current.scrollLeft,
      scrollTop: scrollContainerRef.current.scrollTop,
    };
    setIsDraggingPdf(true);
  };

  const movePdfDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pdfDragRef.current.active || !scrollContainerRef.current) return;
    e.preventDefault();
    const dx = e.clientX - pdfDragRef.current.startX;
    const dy = e.clientY - pdfDragRef.current.startY;
    scrollContainerRef.current.scrollLeft = pdfDragRef.current.scrollLeft - dx;
    scrollContainerRef.current.scrollTop = pdfDragRef.current.scrollTop - dy;
  };

  const endPdfDrag = () => {
    if (!pdfDragRef.current.active) return;
    pdfDragRef.current.active = false;
    setIsDraggingPdf(false);
  };

  const handleAddSignal = () => {
    if (!newSignal.value.trim()) return;
    const trimmed = newSignal.value.trim();
    const dupKey = `${newSignal.category}|${normalizeRegistryKey(trimmed)}`;
    if (normalizeRegistryKey(trimmed) && (doc.manualSignals ?? []).some((s) => `${s.category}|${normalizeRegistryKey(s.value || '')}` === dupKey)) {
      setCleanupFeedback(`"${trimmed}" is already listed as a subject (${newSignal.category})`);
      setTimeout(() => setCleanupFeedback(null), 2500);
      return;
    }
    const signal: ManualSignal = {
      id: `sig-${Date.now()}`,
      category: newSignal.category,
      value: trimmed,
      bias: newSignal.bias,
      politicalBias: newSignal.politicalBias,
      trustScore: newSignal.trustScore,
      priorConvictions: 'Unknown',
      forensicRole: newSignal.forensicRole.trim() || undefined,
      linkedBitIds: []
    };
    onUpdateDoc({ ...doc, manualSignals: [signal, ...doc.manualSignals] });
    setNewSignal({ value: '', category: 'Person', bias: 'Neutral', politicalBias: 'None', trustScore: 50, forensicRole: '' });
  };

  const handleAddBit = () => {
    if (!newBit.text.trim()) return;
    const bit: InformationBit = {
      id: `bit-${Date.now()}`,
      text: newBit.text,
      type: newBit.type,
      timestamp: new Date().toISOString()
    };
    onUpdateDoc({ ...doc, infoFound: [bit, ...doc.infoFound] });
    setNewBit({ text: '', type: 'Insight' });
  };

  const removeSignal = (id: string) => {
    const sig = doc.manualSignals.find(s => s.id === id);
    if (!sig) return;
    onUpdateDoc({
      ...doc,
      manualSignals: doc.manualSignals.filter(s => s.id !== id),
      reprocessSuppressions: suppressionsAfterRemovingSignal(doc.reprocessSuppressions, sig),
    });
  };

  const updateSignal = (id: string, updates: Partial<Pick<ManualSignal, 'politicalBias' | 'trustScore' | 'priorConvictions' | 'value' | 'category' | 'forensicRole'>>) => {
    onUpdateDoc({
      ...doc,
      manualSignals: doc.manualSignals.map(s => s.id === id ? { ...s, ...updates } : s)
    });
  };

  const startEditingSignal = (sig: ManualSignal) => {
    setEditingSignalId(sig.id);
    setEditSignalDraft({ value: sig.value, category: sig.category, forensicRole: sig.forensicRole ?? '' });
  };

  const saveEditingSignal = () => {
    if (!editingSignalId) return;
    const value = editSignalDraft.value.trim();
    if (value) {
      updateSignal(editingSignalId, {
        value,
        category: editSignalDraft.category,
        forensicRole: editSignalDraft.forensicRole.trim() || undefined,
      });
    }
    setEditingSignalId(null);
  };

  const cancelEditingSignal = () => {
    setEditingSignalId(null);
  };

  const removeBit = (id: string) => {
    onUpdateDoc({ ...doc, infoFound: doc.infoFound.filter(b => b.id !== id) });
  };

  const handleAddEvent = () => {
    if (!newEvent.event.trim() || !newEvent.date.trim()) return;
    const ev: TimelineEvent = {
      id: `ev-${Date.now()}`,
      date: newEvent.date,
      event: newEvent.event.trim(),
      linkedDocIds: [doc.id],
      isAiGenerated: false
    };
    const currentTimeline = doc.timeline ?? [];
    onUpdateDoc({ ...doc, timeline: [...currentTimeline, ev].sort((a, b) => (new Date(a.date).getTime() || 0) - (new Date(b.date).getTime() || 0)) });
    setNewEvent({ event: '', date: '' });
  };

  const removeEvent = (id: string) => {
    const currentTimeline = doc.timeline ?? [];
    const ev = currentTimeline.find(e => e.id === id);
    if (!ev) return;
    onUpdateDoc({
      ...doc,
      timeline: currentTimeline.filter(e => e.id !== id),
      reprocessSuppressions: suppressionsAfterRemovingTimelineEvent(doc.reprocessSuppressions, ev),
    });
  };

  const openNonEntityPreview = () => {
    const toRemove = (doc.manualSignals ?? []).filter(s => GeminiService.isLikelyNonEntity(s.value));
    if (toRemove.length === 0) {
      setCleanupFeedback('No likely non-entities found');
      setTimeout(() => setCleanupFeedback(null), 2500);
      return;
    }
    setNonEntityPreview(toRemove);
  };

  const confirmRemoveNonEntities = () => {
    if (!nonEntityPreview?.length) { setNonEntityPreview(null); return; }
    const ids = new Set(nonEntityPreview.map(s => s.id));
    const kept = (doc.manualSignals ?? []).filter(s => !ids.has(s.id));
    let nextSuppress = doc.reprocessSuppressions;
    for (const s of nonEntityPreview) {
      nextSuppress = suppressionsAfterRemovingSignal(nextSuppress, s);
    }
    onUpdateDoc({ ...doc, manualSignals: kept, reprocessSuppressions: nextSuppress });
    setCleanupFeedback(`Removed ${nonEntityPreview.length} signal${nonEntityPreview.length === 1 ? '' : 's'}`);
    setTimeout(() => setCleanupFeedback(null), 3500);
    setNonEntityPreview(null);
  };

  const handleRemoveLocationEntry = (loc: { name: string; lat: number; lng: number; source: 'extracted' | 'tagged' }) => {
    if (loc.source === 'extracted') {
      const nextLocations = (doc.locations ?? []).filter(l => !(l.name === loc.name && l.lat === loc.lat && l.lng === loc.lng));
      onUpdateDoc({
        ...doc,
        locations: nextLocations,
        reprocessSuppressions: suppressionsAfterRemovingExtractedLocation(doc.reprocessSuppressions, loc.name),
      });
    } else {
      const nextSignals = (doc.manualSignals ?? []).filter(s => !(s.category === 'Location' && s.value === loc.name));
      onUpdateDoc({
        ...doc,
        manualSignals: nextSignals,
        reprocessSuppressions: suppressionsAfterRemovingTaggedLocation(doc.reprocessSuppressions, loc.name),
      });
    }
  };

  const handleAddLocationFromLocationsTab = () => {
    const value = newLocationName.trim();
    if (!value) return;
    const exists = (doc.manualSignals ?? []).some(
      (signal) => signal.category === 'Location' && signal.value.trim().toLowerCase() === value.toLowerCase()
    );
    if (exists) {
      setCleanupFeedback(`"${value}" is already tagged as a location`);
      setTimeout(() => setCleanupFeedback(null), 2500);
      return;
    }
    const signal: ManualSignal = {
      id: `sig-${Date.now()}`,
      category: 'Location',
      value,
      bias: 'Neutral',
      politicalBias: 'None',
      trustScore: 50,
      priorConvictions: 'Unknown',
      linkedBitIds: [],
    };
    onUpdateDoc({ ...doc, manualSignals: [signal, ...(doc.manualSignals ?? [])] });
    setNewLocationName('');
  };

  const getPinnedRegistryEntry = (value: string) => {
    const key = normalizeRegistryKey(value);
    return key ? entityRegistry[key] : undefined;
  };

  const isPinnedGlobally = (value: string) => Boolean(getPinnedRegistryEntry(value));
  const getLeanMarkerClass = (lean?: PoliticalLean) => (lean && lean !== 'None' ? LEAN_MARKER_CLASS[lean] : null);

  const handlePinToRegistry = async (entry: { id: string; value: string; category: ManualSignal['category'] }) => {
    if (!entry.value?.trim()) return;
    try {
      setPinningGlobal(entry.id);
      const current = entityRegistry;
      const key = normalizeRegistryKey(entry.value);
      if (!key) return;
      if (current[key]) {
        setCleanupFeedback(`"${entry.value}" is already pinned globally as ${current[key].category}`);
        setTimeout(() => setCleanupFeedback(null), 3000);
        return;
      }
      const next: EntityRegistry = {
        ...current,
        [key]: {
          name: entry.value.trim(),
          category: entry.category,
          notes: current[key]?.notes,
        },
      };
      await VaultService.saveEntityRegistry(next);
      setEntityRegistry(next);
      setCleanupFeedback(`Pinned "${entry.value}" as global ${entry.category}`);
      setTimeout(() => setCleanupFeedback(null), 3000);
    } catch (e) {
      console.error(e);
      setCleanupFeedback('Failed to update entity registry.');
      setTimeout(() => setCleanupFeedback(null), 3000);
    } finally {
      setPinningGlobal(null);
    }
  };

  const handleTranslateDoc = async () => {
    if (!doc?.textContent?.trim() || translatingDoc) return;
    setTranslatingDoc(true);
    setTranslationProgress('Loading…');
    try {
      const result = await translateTagalogToEnglish(doc.textContent, maxTranslationChunkSize, (phase, pct) => {
        setTranslationProgress(phase === 'loading' ? `Loading model… ${pct}%` : `Translating… ${pct}%`);
      });
      onUpdateDoc({ ...doc, translatedText: result });
      setShowTranslated(true);
      setTranslationProgress(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setTranslationProgress(`Failed: ${msg.slice(0, 60)}`);
      setTimeout(() => setTranslationProgress(null), 4000);
    } finally {
      setTranslatingDoc(false);
    }
  };

  const handleOfflineLlmAnalyze = async () => {
    if (!doc?.textContent?.trim() || webGpuAvailable === false) return;
    setOfflineLlmLoading(true);
    setOfflineLlmProgress(null);
    setOfflineLlmResult(null);
    try {
      const result = await extractStructuredData(doc.textContent, {
        temperature: 0.1,
        maxTokens: 1024,
        onProgress: setOfflineLlmProgress,
      });
      setOfflineLlmResult(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setOfflineLlmResult({ raw: `Error: ${msg}. Check WebGPU, model download, or try again.` });
    } finally {
      setOfflineLlmLoading(false);
      setOfflineLlmProgress(null);
    }
  };

  const sortedTimeline = (doc?.timeline ?? []).slice().sort((a, b) => (new Date(a.date).getTime() || 0) - (new Date(b.date).getTime() || 0));

  const readerLocationsCombined = React.useMemo(() => {
    if (!doc) return [] as { name: string; lat: number; lng: number; source: 'extracted' | 'tagged' }[];
    const extracted = (doc.locations ?? []).map(loc => ({ name: loc.name, lat: loc.lat, lng: loc.lng, source: 'extracted' as const }));
    const tagged = (doc.manualSignals ?? []).filter(s => s.category === 'Location').map(s => ({ name: s.value, lat: 0, lng: 0, source: 'tagged' as const }));
    return [...extracted, ...tagged];
  }, [doc]);

  return {
    doc,
    onBack,
    onUpdateDoc,
    onRunOcr,
    onDeepScan,
    onFullPipeline,
    nlpRunningDocId,
    runAiRunningDocId,
    runAiProgress,
    isDarkMode,
    wikis,
    setWikis,
    maxTranslationChunkSize,
    viewMode,
    setViewMode,
    sidebarMode,
    setSidebarMode,
    showSidebar,
    setShowSidebar,
    showTranslated,
    setShowTranslated,
    sideBySideTranslation,
    setSideBySideTranslation,
    translatingDoc,
    setTranslatingDoc,
    translationProgress,
    setTranslationProgress,
    scrollContainerRef,
    newEvent,
    setNewEvent,
    newSignal,
    setNewSignal,
    newBit,
    setNewBit,
    editingSignalId,
    setEditingSignalId,
    editSignalDraft,
    setEditSignalDraft,
    docZoom,
    setDocZoom,
    offlineLlmLoading,
    setOfflineLlmLoading,
    offlineLlmProgress,
    setOfflineLlmProgress,
    offlineLlmResult,
    setOfflineLlmResult,
    webGpuAvailable,
    setWebGpuAvailable,
    cleanupFeedback,
    setCleanupFeedback,
    nonEntityPreview,
    setNonEntityPreview,
    pinningGlobal,
    setPinningGlobal,
    entityRegistry,
    setEntityRegistry,
    editingOcrText,
    setEditingOcrText,
    editedOcrText,
    setEditedOcrText,
    savingOcrEdits,
    setSavingOcrEdits,
    newLocationName,
    setNewLocationName,
    setEditingLockedPublisher,
    setEditingLockedAuthor,
    setIsDraggingPdf,
    editingLockedPublisher,
    editingLockedAuthor,
    isDraggingPdf,
    pdfDragRef,
    zoomIn,
    zoomOut,
    zoomReset,
    scrollToPage,
    startPdfDrag,
    movePdfDrag,
    endPdfDrag,
    handleAddSignal,
    handleAddBit,
    removeSignal,
    updateSignal,
    startEditingSignal,
    saveEditingSignal,
    cancelEditingSignal,
    removeBit,
    handleAddEvent,
    removeEvent,
    openNonEntityPreview,
    confirmRemoveNonEntities,
    handleRemoveLocationEntry,
    handleAddLocationFromLocationsTab,
    getPinnedRegistryEntry,
    isPinnedGlobally,
    getLeanMarkerClass,
    handlePinToRegistry,
    handleTranslateDoc,
    handleOfflineLlmAnalyze,
    sortedTimeline,
    readerLocationsCombined,
  };
}

export type ReaderSession = ReturnType<typeof useReaderSession>;

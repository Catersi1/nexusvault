
import React, { useState, useRef, useEffect } from 'react';
import { 
  FileText, ArrowLeft, BookOpen, User, Globe, Building, Fingerprint, 
  Plus, CheckCircle2, Info, ListCheck, Milestone, MapPin, Search, FileSearch, Menu, X,
  ShieldCheck, Zap, Hash, Database, Trash2, Save, ScanLine, Loader2, Calendar, Pencil, ZoomIn, ZoomOut, Cpu, AlertTriangle, Languages, Columns
} from 'lucide-react';
import { DocumentData, ManualSignal, InformationBit, InfoBitType, PoliticalLean, PriorConvictions, ForensicWiki, TimelineEvent, EntityRegistry } from '../types';
import { GeminiService } from '../services/geminiService';
import {
  extractStructuredData,
  isWebGPUAvailable,
  type ExtractedStructuredData,
  type InitProgressReport,
} from '../services/llmService';
import { translateTagalogToEnglish } from '../services/TranslationService';
import { VaultService } from '../services/vaultService';
import { normalizeRegistryKey } from '../utils/entityRegistryUtils';
import {
  suppressionsAfterRemovingExtractedLocation,
  suppressionsAfterRemovingSignal,
  suppressionsAfterRemovingTaggedLocation,
  suppressionsAfterRemovingTimelineEvent,
} from '../utils/reprocessSuppressions';

function OfflineLlmResultView({ data, isDarkMode }: { data: ExtractedStructuredData; isDarkMode: boolean }) {
  const { summary, entities, keyFacts, structuredFields, tables, rawInsights, raw } = data;
  const entitiesRecord = entities && !Array.isArray(entities) ? entities as Record<string, string[]> : null;
  const entitiesList = Array.isArray(entities) ? entities as { name: string; type: string }[] : null;
  const hasEntities = entitiesRecord ? Object.values(entitiesRecord).some(arr => arr?.length > 0) : (entitiesList?.length ?? 0) > 0;
  const hasStructured = summary || hasEntities || (keyFacts && keyFacts.length > 0) || (structuredFields && Object.keys(structuredFields).length > 0) || (tables && tables.length > 0) || rawInsights;
  return (
    <div className="space-y-4 text-sm">
      {summary && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Summary</p>
          <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>{summary}</p>
        </div>
      )}
      {entitiesRecord && Object.entries(entitiesRecord).map(([type, arr]) => (arr?.length ? (
        <div key={type}>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">{type}</p>
          <div className="flex flex-wrap gap-2">
            {arr.map((name, i) => (
              <span key={i} className={`px-2 py-1 rounded-lg text-[10px] font-bold ${isDarkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-800'}`}>
                {name}
              </span>
            ))}
          </div>
        </div>
      ) : null))}
      {entitiesList && entitiesList.length > 0 && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Entities</p>
          <div className="flex flex-wrap gap-2">
            {entitiesList.map((e, i) => (
              <span key={i} className={`px-2 py-1 rounded-lg text-[10px] font-bold ${isDarkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-800'}`}>
                {e.name} <span className="text-slate-500">({e.type})</span>
              </span>
            ))}
          </div>
        </div>
      )}
      {keyFacts && keyFacts.length > 0 && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Key facts</p>
          <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
            {keyFacts.map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        </div>
      )}
      {structuredFields && Object.keys(structuredFields).length > 0 && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Structured fields</p>
          <pre className={`p-3 rounded-xl text-[10px] overflow-x-auto ${isDarkMode ? 'bg-slate-950 text-slate-300' : 'bg-slate-50 text-slate-700'}`}>
            {JSON.stringify(structuredFields, null, 2)}
          </pre>
        </div>
      )}
      {tables && tables.length > 0 && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Tables</p>
          <pre className={`p-3 rounded-xl text-[10px] overflow-x-auto ${isDarkMode ? 'bg-slate-950 text-slate-300' : 'bg-slate-50 text-slate-700'}`}>
            {JSON.stringify(tables, null, 2)}
          </pre>
        </div>
      )}
      {rawInsights && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Raw insights</p>
          <p className={isDarkMode ? 'text-slate-400' : 'text-slate-600'}>{rawInsights}</p>
        </div>
      )}
      {!hasStructured && raw && (
        <div className="space-y-2">
          {raw.startsWith('Error:') || raw.toLowerCase().includes('failed') ? (
            <p className="text-[9px] font-black uppercase text-rose-500">Offline LLM error</p>
          ) : null}
          <pre className={`p-3 rounded-xl text-[10px] overflow-x-auto whitespace-pre-wrap ${isDarkMode ? 'bg-slate-950 text-slate-300' : 'bg-slate-50 text-slate-700'}`}>{raw}</pre>
        </div>
      )}
    </div>
  );
}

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

const SIGNAL_CATEGORIES: ManualSignal['category'][] = ['Person', 'Entity', 'Location', 'Publisher', 'Author', 'Document', 'Official Record', 'Topic'];

/** Saturated fills + ring/glow so dots stay vivid on amber auto-detect rows and dark UI. */
const LEAN_MARKER_CLASS: Record<Exclude<PoliticalLean, 'None'>, string> = {
  Left: 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.9)] ring-1 ring-white/90 dark:ring-slate-950/80',
  Center: 'bg-slate-300 dark:bg-slate-400 shadow-[0_0_5px_rgba(148,163,184,0.85)] ring-1 ring-white/90 dark:ring-slate-950/80',
  Right: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)] ring-1 ring-white/90 dark:ring-slate-950/80',
};

const ReaderView: React.FC<Props> = ({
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
}) => {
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

  if (!doc) return <div className="p-20 text-center opacity-40 uppercase font-black tracking-widest">Registry Locked</div>;

  useEffect(() => {
    // Reset OCR edit buffer when document changes
    setEditingOcrText(false);
    setEditedOcrText(null);
    setSavingOcrEdits(false);
    setEditingLockedPublisher(false);
    setEditingLockedAuthor(false);
  }, [doc.id]);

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

  const sortedTimeline = (doc.timeline ?? []).slice().sort((a, b) => (new Date(a.date).getTime() || 0) - (new Date(b.date).getTime() || 0));

  const readerLocationsCombined = React.useMemo(() => {
    const extracted = (doc.locations ?? []).map(loc => ({ name: loc.name, lat: loc.lat, lng: loc.lng, source: 'extracted' as const }));
    const tagged = (doc.manualSignals ?? []).filter(s => s.category === 'Location').map(s => ({ name: s.value, lat: 0, lng: 0, source: 'tagged' as const }));
    return [...extracted, ...tagged];
  }, [doc.locations, doc.manualSignals]);

  return (
    <div className={`h-full flex flex-col transition-colors overflow-hidden ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'}`}>
      
      <header className={`px-4 py-3 border-b flex items-center justify-between flex-shrink-0 z-50 ${isDarkMode ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'} backdrop-blur-md`}>
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all"><ArrowLeft size={18} /></button>
          <div className="min-w-0">
            <h2 className="text-[10px] font-black uppercase truncate max-w-[150px]">{doc.title}</h2>
            <p className="text-[7px] font-bold text-slate-500 uppercase">Category: {doc.docCategory || 'Unclassified'}</p>
            {(doc.author || doc.publisher) && (
              <p className="text-[7px] font-bold text-slate-400 dark:text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                {doc.author && (
                  <span className="inline-flex items-center gap-1">
                    <span>Author: {doc.author}</span>
                    {getLeanMarkerClass(doc.authorPoliticalLean) && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${getLeanMarkerClass(doc.authorPoliticalLean)}`}
                        title={`Author political lean: ${doc.authorPoliticalLean}`}
                      />
                    )}
                  </span>
                )}
                {doc.author && doc.publisher && <span className="text-slate-500">·</span>}
                {doc.publisher && (
                  <span className="inline-flex items-center gap-1">
                    <span>Publisher: {doc.publisher}</span>
                    {getLeanMarkerClass(doc.publisherPoliticalLean) && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${getLeanMarkerClass(doc.publisherPoliticalLean)}`}
                        title={`Publisher political lean: ${doc.publisherPoliticalLean}`}
                      />
                    )}
                  </span>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
           {(onRunOcr || onFullPipeline) && (
             doc.status === 'pending' ? (
               onFullPipeline ? (
                 <button
                   type="button"
                   onClick={() => onFullPipeline(doc)}
                   className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-amber-600 via-indigo-600 to-violet-600 hover:from-amber-500 hover:via-indigo-500 hover:to-violet-500 text-white rounded-lg text-[9px] font-black uppercase tracking-widest shadow-md transition-all"
                   title="OCR, then NLP (entities, timeline, locations) and Run AI if enabled in Settings — same as Library Process"
                 >
                   <Zap size={14} /> Process
                 </button>
               ) : (
                 <button
                   type="button"
                   onClick={() => onRunOcr?.(doc.id)}
                   className="flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-[9px] font-black uppercase tracking-widest shadow-md transition-all"
                 >
                   <ScanLine size={14} /> Run OCR
                 </button>
               )
             ) : doc.status === 'processing' ? (
               <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-700 text-slate-300 text-[9px] font-black uppercase">
                 <Loader2 size={14} className="animate-spin" /> OCR {doc.ocrProgress ?? 0}%
               </div>
             ) : (
               <span className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[9px] font-black uppercase border border-emerald-500/20">
                 <CheckCircle2 size={14} /> OCR complete
               </span>
             )
           )}
           {doc.status === 'complete' && doc.textContent?.trim() && onFullPipeline && (
             runAiRunningDocId === doc.id ? (
               <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20 text-[9px] font-black uppercase">
                 <Loader2 size={14} className="animate-spin flex-shrink-0" />
                 AI {runAiProgress ?? 0}%
               </div>
             ) : nlpRunningDocId === doc.id ? (
               <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[9px] font-black uppercase">
                 <Loader2 size={14} className="animate-spin flex-shrink-0" />
                 NLP…
               </div>
             ) : doc.hasAiAnalysis ? (
               <button
                 type="button"
                 onClick={() => onFullPipeline(doc)}
                 className="flex items-center gap-1.5 px-3 py-2 bg-slate-600 hover:bg-slate-500 dark:bg-slate-500 dark:hover:bg-slate-400 text-white rounded-lg text-[9px] font-black uppercase tracking-widest shadow border border-slate-500/50 transition-all"
                 title="Reprocess this document (NLP → Run AI if enabled)"
               >
                 <Zap size={14} /> Redo
               </button>
             ) : (
               <button
                 type="button"
                 onClick={() => onFullPipeline(doc)}
                 className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-amber-600 via-indigo-600 to-violet-600 hover:from-amber-500 hover:via-indigo-500 hover:to-violet-500 text-white rounded-lg text-[9px] font-black uppercase tracking-widest shadow-md transition-all"
                 title="Run NLP on text (entities, locations, timeline) and queue Run AI if enabled in Settings"
               >
                 <Zap size={14} /> Process
               </button>
             )
           )}
           {doc.status === 'complete' && doc.textContent?.trim() && (
             webGpuAvailable === false ? (
               <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[8px] font-bold" title="WebGPU required for offline LLM. Use Chrome/Edge with GPU or try @xenova/transformers for classical NER.">
                 <AlertTriangle size={12} /> No WebGPU
               </div>
             ) : (
               <button
                 onClick={handleOfflineLlmAnalyze}
                 disabled={offlineLlmLoading}
                 className="flex items-center gap-1.5 px-3 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white rounded-lg text-[9px] font-black uppercase tracking-widest shadow-md transition-all"
                 title="3B fully abliterated — zero refusals. NER and structured extraction in-browser (offline after first load)."
               >
                 {offlineLlmLoading ? <Loader2 size={14} className="animate-spin" /> : <Cpu size={14} />}
                 Offline LLM (3B Fully Abliterated — Zero Refusals)
               </button>
             )
           )}
           <div className={`flex p-1 rounded-xl border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
              <button onClick={() => setViewMode('transcript')} className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase transition-all ${viewMode === 'transcript' ? 'bg-white dark:bg-slate-700 shadow-sm' : 'text-slate-500'}`}>Text</button>
              <button onClick={() => setViewMode('source')} className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase transition-all ${viewMode === 'source' ? 'bg-white dark:bg-slate-700 shadow-sm' : 'text-slate-500'}`}>PDF</button>
           </div>
          {viewMode === 'transcript' && doc?.textContent?.trim() && (
            <div className={`flex items-center gap-2 flex-wrap rounded-xl border p-1 ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
              <button
                onClick={() => setShowTranslated(!showTranslated)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[8px] font-black uppercase transition-all ${showTranslated ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30' : 'text-slate-500'}`}
                title="Show English translation when available"
              >
                <Languages size={12} /> Translated
              </button>
              {showTranslated && (
                <button
                  onClick={() => setSideBySideTranslation(!sideBySideTranslation)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[8px] font-black uppercase transition-all ${sideBySideTranslation ? 'bg-slate-600 text-white' : 'text-slate-500'}`}
                  title="Original left, translation right"
                >
                  <Columns size={12} /> Side-by-side
                </button>
              )}
              {showTranslated && !doc.translatedText && (
                <button
                  onClick={handleTranslateDoc}
                  disabled={translatingDoc}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-[8px] font-black uppercase"
                  title="Translate Tagalog to English (offline NLLB)"
                >
                  {translatingDoc ? <Loader2 size={12} className="animate-spin" /> : <Languages size={12} />}
                  {translatingDoc && translationProgress ? translationProgress.slice(0, 20) : 'Translate this doc'}
                </button>
              )}
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const next = !editingOcrText;
                    setEditingOcrText(next);
                    if (next && editedOcrText == null) {
                      setEditedOcrText(doc.textContent || '');
                    }
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[8px] font-black uppercase border transition-all ${
                    editingOcrText
                      ? isDarkMode
                        ? 'bg-slate-700 border-slate-500 text-emerald-300'
                        : 'bg-white border-emerald-500 text-emerald-600'
                      : isDarkMode
                        ? 'border-slate-600 text-slate-400 hover:bg-slate-700'
                        : 'border-slate-300 text-slate-500 hover:bg-white'
                  }`}
                  title="Toggle manual cleanup of extracted OCR text"
                >
                  <Pencil size={11} />
                  {editingOcrText ? 'Editing OCR' : 'Edit OCR text'}
                </button>
              </div>
            </div>
          )}
           <div className={`flex items-center gap-0.5 rounded-xl border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'}`} title="Document zoom">
             <button onClick={zoomOut} className="p-2 rounded-l-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors" aria-label="Zoom out"><ZoomOut size={14} /></button>
             <button onClick={zoomReset} className="min-w-[2.25rem] py-2 text-[9px] font-black tabular-nums" aria-label="Reset zoom">{docZoom}%</button>
             <button onClick={zoomIn} className="p-2 rounded-r-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors" aria-label="Zoom in"><ZoomIn size={14} /></button>
           </div>
           <button onClick={() => setShowSidebar(!showSidebar)} className="md:hidden p-2 bg-indigo-600 text-white rounded-lg shadow-lg">
             {showSidebar ? <X size={16} /> : <Menu size={16} />}
           </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden relative">
        
        {/* Responsive Secondary Sidebar */}
        <aside className={`${showSidebar ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 md:translate-y-0 md:opacity-100'} absolute md:relative top-0 left-0 right-0 md:right-auto md:w-72 lg:w-80 h-auto md:h-full border-b md:border-b-0 md:border-r flex flex-col overflow-hidden flex-shrink-0 transition-all duration-300 z-40 ${isDarkMode ? 'bg-slate-900 border-slate-800 shadow-2xl' : 'bg-slate-50 border-slate-100 shadow-lg'}`}>
          <div className="p-2 border-b flex gap-1 bg-slate-950/5">
             <button
               onClick={() => setSidebarMode('pages')}
               className={`flex-1 p-2 rounded-lg text-[7px] font-black uppercase tracking-widest transition-all ${sidebarMode === 'pages' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500'}`}
             >
               Index
               {doc.pagePreviews.length > 0 && (
                 <span className="ml-1 min-w-[1.1rem] h-4 px-1 rounded-md bg-slate-900/60 text-white text-[8px] inline-flex items-center justify-center">
                   {doc.pagePreviews.length}
                 </span>
               )}
             </button>
             <button
               onClick={() => setSidebarMode('signals')}
               className={`flex-1 p-2 rounded-lg text-[7px] font-black uppercase tracking-widest transition-all ${sidebarMode === 'signals' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500'}`}
             >
               Signals
               {(doc.manualSignals ?? []).length > 0 && (
                 <span className="ml-1 min-w-[1.1rem] h-4 px-1 rounded-md bg-slate-900/60 text-white text-[8px] inline-flex items-center justify-center">
                   {(doc.manualSignals ?? []).length}
                 </span>
               )}
             </button>
             <button
               onClick={() => setSidebarMode('intel')}
               className={`flex-1 p-2 rounded-lg text-[7px] font-black uppercase tracking-widest transition-all ${sidebarMode === 'intel' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500'}`}
             >
               Intel
               {(doc.infoFound ?? []).length > 0 && (
                 <span className="ml-1 min-w-[1.1rem] h-4 px-1 rounded-md bg-slate-900/60 text-white text-[8px] inline-flex items-center justify-center">
                   {(doc.infoFound ?? []).length}
                 </span>
               )}
             </button>
             <button
               onClick={() => setSidebarMode('events')}
               className={`flex-1 p-2 rounded-lg text-[7px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-1 ${sidebarMode === 'events' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500'}`}
             >
               Events
               {sortedTimeline.length > 0 && (
                 <span className="min-w-[1.25rem] h-4 px-1 rounded-md bg-slate-900/60 text-white text-[8px] flex items-center justify-center">
                   {sortedTimeline.length}
                 </span>
               )}
             </button>
             <button
               onClick={() => setSidebarMode('locations')}
               className={`flex-1 p-2 rounded-lg text-[7px] font-black uppercase tracking-widest transition-all ${sidebarMode === 'locations' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500'}`}
             >
               Locations
               {readerLocationsCombined.length > 0 && (
                 <span className="ml-1 min-w-[1.1rem] h-4 px-1 rounded-md bg-slate-900/60 text-white text-[8px] inline-flex items-center justify-center">
                   {readerLocationsCombined.length}
                 </span>
               )}
             </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-6 max-h-[50vh] md:max-h-full scrollbar-hide">
            {sidebarMode === 'pages' ? (
              <div className="grid grid-cols-4 md:grid-cols-2 gap-2">
                {doc.pagePreviews.map((p, i) => (
                  <button key={i} onClick={() => scrollToPage(i)} className="w-full group rounded-lg border-2 border-transparent hover:border-indigo-500 transition-all overflow-hidden relative aspect-[3/4]">
                    <img src={p} className="w-full h-full object-cover opacity-80" />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 text-[10px] text-white font-black">{i+1}</div>
                  </button>
                ))}
              </div>
            ) : sidebarMode === 'signals' ? (
              <div className="space-y-6">
                 <div className="space-y-3">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Tag Signal</p>
                    <input 
                      value={newSignal.value} onChange={e => setNewSignal({...newSignal, value: e.target.value})}
                      placeholder="Name, title, or record..."
                      className={`w-full p-2.5 rounded-xl text-[10px] font-black border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                    />
                    <textarea
                      value={newSignal.forensicRole}
                      onChange={e => setNewSignal({ ...newSignal, forensicRole: e.target.value })}
                      placeholder="Description / why this matters..."
                      className={`w-full h-20 p-2.5 rounded-xl text-[10px] font-medium border outline-none resize-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                    />
                    <div className="flex gap-2">
                      <select 
                        value={newSignal.category} onChange={e => setNewSignal({...newSignal, category: e.target.value as ManualSignal['category']})}
                        className={`flex-1 p-2 rounded-xl text-[8px] font-black uppercase border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                      >
                        {SIGNAL_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <button onClick={handleAddSignal} className="p-2 bg-indigo-600 text-white rounded-xl shadow-lg"><Plus size={16} /></button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[7px] font-black text-slate-500 uppercase block mb-1">Political lean</label>
                        <select 
                          value={newSignal.politicalBias} onChange={e => setNewSignal({...newSignal, politicalBias: e.target.value as PoliticalLean})}
                          className={`w-full p-2 rounded-lg text-[8px] font-black border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                        >
                          {(['None', 'Left', 'Center', 'Right'] as const).map(l => <option key={l} value={l}>{l}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-[7px] font-black text-slate-500 uppercase block mb-1">Trust (0–100)</label>
                        <input 
                          type="number" min={0} max={100} value={newSignal.trustScore}
                          onChange={e => setNewSignal({...newSignal, trustScore: Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0))})}
                          className={`w-full p-2 rounded-lg text-[8px] font-black border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                        />
                      </div>
                    </div>
                 </div>

                 {/* Manual publisher / author override */}
                 <div className="space-y-2 border-t pt-4 border-slate-500/10">
                   <p className="text-[8px] font-black text-slate-500 uppercase">Document source fields</p>
                   <div className="space-y-2">
                     <div>
                       <label className="text-[7px] font-black text-slate-500 uppercase block mb-1">Document title</label>
                       <input
                         type="text"
                         value={doc.title ?? ''}
                         onChange={(e) => onUpdateDoc({ ...doc, title: e.target.value })}
                         placeholder="Detected or assigned document title…"
                         className={`w-full p-2 rounded-xl text-[10px] font-medium border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                       />
                     </div>
                     <div>
                       <label className="text-[7px] font-black text-slate-500 uppercase block mb-1">Document political lean</label>
                       <select
                         value={doc.docBias ?? 'None'}
                         onChange={(e) => onUpdateDoc({ ...doc, docBias: e.target.value as PoliticalLean })}
                         className={`w-full p-2 rounded-xl text-[8px] font-black uppercase border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                       >
                         {(['None', 'Left', 'Center', 'Right'] as const).map((lean) => <option key={lean} value={lean}>{lean}</option>)}
                       </select>
                     </div>
                     <div>
                       <label className="text-[7px] font-black text-slate-500 uppercase flex items-center gap-1 mb-1">
                         <span>Publisher</span>
                         {getLeanMarkerClass(doc.publisherPoliticalLean) && (
                           <span
                             className={`w-2 h-2 rounded-full ${getLeanMarkerClass(doc.publisherPoliticalLean)}`}
                             title={`Publisher political lean: ${doc.publisherPoliticalLean}`}
                           />
                         )}
                       </label>
                       <div className="flex gap-2">
                         <input
                           type="text"
                           value={doc.publisher ?? ''}
                           onChange={(e) => onUpdateDoc({ ...doc, publisher: e.target.value })}
                           disabled={Boolean(doc.publisherAutoDetected) && !editingLockedPublisher}
                           placeholder="Organization / outlet…"
                           className={`flex-1 min-w-0 p-2 rounded-xl text-[10px] font-medium border outline-none ${
                             doc.publisherAutoDetected
                               ? isDarkMode
                                 ? editingLockedPublisher
                                   ? 'bg-amber-500/10 border-amber-500/50 text-amber-100'
                                   : 'bg-amber-500/15 border-amber-500/40 text-amber-200 cursor-not-allowed'
                                 : editingLockedPublisher
                                   ? 'bg-amber-50 border-amber-400 text-amber-900'
                                   : 'bg-amber-100 border-amber-300 text-amber-900 cursor-not-allowed'
                               : isDarkMode
                                 ? 'bg-slate-950 border-slate-800'
                                 : 'bg-white border-slate-200 shadow-inner'
                           }`}
                           title={doc.publisherAutoDetected ? (editingLockedPublisher ? 'Editing auto-detected publisher. Click Lock to acknowledge the corrected permanent value.' : 'Publisher auto-detected during processing and locked from editing') : undefined}
                         />
                         {doc.publisherAutoDetected && (
                           <button
                             type="button"
                             onClick={() => setEditingLockedPublisher((prev) => !prev)}
                             className={`px-2 py-1 rounded-xl text-[8px] font-black uppercase border ${
                               editingLockedPublisher
                                 ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                 : 'border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10'
                             }`}
                             title={editingLockedPublisher ? 'Lock corrected publisher and return to acknowledged orange state' : 'Temporarily unlock auto-detected publisher for editing'}
                           >
                             {editingLockedPublisher ? 'Lock' : 'Edit'}
                           </button>
                         )}
                         <select
                           value={doc.publisherPoliticalLean ?? 'None'}
                           onChange={(e) => onUpdateDoc({ ...doc, publisherPoliticalLean: e.target.value as PoliticalLean })}
                           className={`w-24 p-2 rounded-xl text-[8px] font-black uppercase border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                           title="Publisher political lean"
                         >
                           {(['None', 'Left', 'Center', 'Right'] as const).map((lean) => <option key={lean} value={lean}>{lean}</option>)}
                         </select>
                       </div>
                     </div>
                     <div>
                       <label className="text-[7px] font-black text-slate-500 uppercase flex items-center gap-1 mb-1">
                         <span>Author</span>
                         {getLeanMarkerClass(doc.authorPoliticalLean) && (
                           <span
                             className={`w-2 h-2 rounded-full ${getLeanMarkerClass(doc.authorPoliticalLean)}`}
                             title={`Author political lean: ${doc.authorPoliticalLean}`}
                           />
                         )}
                       </label>
                       <div className="flex gap-2">
                         <input
                           type="text"
                           value={doc.author ?? ''}
                           onChange={(e) => onUpdateDoc({ ...doc, author: e.target.value })}
                           disabled={Boolean(doc.authorAutoDetected) && !editingLockedAuthor}
                           placeholder="Person or author name…"
                           className={`flex-1 min-w-0 p-2 rounded-xl text-[10px] font-medium border outline-none ${
                             doc.authorAutoDetected
                               ? isDarkMode
                                 ? editingLockedAuthor
                                   ? 'bg-amber-500/10 border-amber-500/50 text-amber-100'
                                   : 'bg-amber-500/15 border-amber-500/40 text-amber-200 cursor-not-allowed'
                                 : editingLockedAuthor
                                   ? 'bg-amber-50 border-amber-400 text-amber-900'
                                   : 'bg-amber-100 border-amber-300 text-amber-900 cursor-not-allowed'
                               : isDarkMode
                                 ? 'bg-slate-950 border-slate-800'
                                 : 'bg-white border-slate-200 shadow-inner'
                           }`}
                           title={doc.authorAutoDetected ? (editingLockedAuthor ? 'Editing auto-detected author. Click Lock to acknowledge the corrected permanent value.' : 'Author auto-detected during processing and locked from editing') : undefined}
                         />
                         {doc.authorAutoDetected && (
                           <button
                             type="button"
                             onClick={() => setEditingLockedAuthor((prev) => !prev)}
                             className={`px-2 py-1 rounded-xl text-[8px] font-black uppercase border ${
                               editingLockedAuthor
                                 ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                 : 'border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10'
                             }`}
                             title={editingLockedAuthor ? 'Lock corrected author and return to acknowledged orange state' : 'Temporarily unlock auto-detected author for editing'}
                           >
                             {editingLockedAuthor ? 'Lock' : 'Edit'}
                           </button>
                         )}
                         <select
                           value={doc.authorPoliticalLean ?? 'None'}
                           onChange={(e) => onUpdateDoc({ ...doc, authorPoliticalLean: e.target.value as PoliticalLean })}
                           className={`w-24 p-2 rounded-xl text-[8px] font-black uppercase border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                           title="Author political lean"
                         >
                           {(['None', 'Left', 'Center', 'Right'] as const).map((lean) => <option key={lean} value={lean}>{lean}</option>)}
                         </select>
                       </div>
                     </div>
                   </div>
                 </div>

                 <div className="space-y-2 border-t pt-4 border-slate-500/10">
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                      <p className="text-[8px] font-black text-slate-500 uppercase">Active Signal Ledger ({doc.manualSignals.length})</p>
                      <button
                        type="button"
                        onClick={openNonEntityPreview}
                        className="text-[7px] font-black uppercase text-amber-600 dark:text-amber-400 hover:underline"
                        title="Preview and remove signals that look like common words, numbers, or section headers"
                      >
                        Remove non-entities
                      </button>
                    </div>
                    {nonEntityPreview !== null && (
                      <div className={`rounded-xl border p-3 space-y-3 ${isDarkMode ? 'bg-slate-900 border-amber-500/40' : 'bg-amber-50 border-amber-300'}`}>
                        <p className="text-[8px] font-black uppercase text-amber-700 dark:text-amber-400">
                          Review — {nonEntityPreview.length} item{nonEntityPreview.length === 1 ? '' : 's'} deemed not a person/entity/publisher/author
                        </p>
                        <ul className="max-h-32 overflow-y-auto space-y-1">
                          {nonEntityPreview.map(s => (
                            <li key={s.id} className="flex items-center gap-2 text-[10px]">
                              <span className={`font-bold truncate flex-1 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`} title={s.value}>{s.value}</span>
                              <span className="text-[8px] font-black text-slate-500 uppercase shrink-0">{s.category}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="flex gap-2">
                          <button type="button" onClick={confirmRemoveNonEntities} className="flex-1 py-2 rounded-lg bg-rose-600 text-white text-[9px] font-black uppercase">Remove these {nonEntityPreview.length}</button>
                          <button type="button" onClick={() => setNonEntityPreview(null)} className="flex-1 py-2 rounded-lg border border-slate-400 text-slate-600 dark:text-slate-400 text-[9px] font-black uppercase">Cancel</button>
                        </div>
                      </div>
                    )}
                    {cleanupFeedback && (
                      <p className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 py-1">{cleanupFeedback}</p>
                    )}
                    {[...(doc.manualSignals ?? [])]
                      .sort((a, b) => {
                        const aPinned = isPinnedGlobally(a.value);
                        const bPinned = isPinnedGlobally(b.value);
                        if (aPinned !== bPinned) return aPinned ? 1 : -1;
                        return (a.value || '').localeCompare(b.value || '', undefined, { sensitivity: 'base' });
                      })
                      .map(sig => {
                      const pinnedEntry = getPinnedRegistryEntry(sig.value);
                      const isPinned = Boolean(pinnedEntry);
                      const hasLean = sig.politicalBias !== undefined;
                      const hasTrust = sig.trustScore !== undefined;
                      const isComplete = hasLean && hasTrust;
                      const isEditing = editingSignalId === sig.id;
                      return (
                      <div key={sig.id} className={`p-2.5 rounded-lg border space-y-2 ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-white border-slate-100 shadow-sm'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span 
                              className={`flex-shrink-0 w-2 h-2 rounded-full ${isComplete ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.6)]' : 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.6)]'}`}
                              title={isComplete ? 'Political lean and trust set' : 'Set political lean and trust'}
                            />
                            {isEditing ? (
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <input 
                                  value={editSignalDraft.value} 
                                  onChange={e => setEditSignalDraft(d => ({ ...d, value: e.target.value }))}
                                  placeholder="Subject name..."
                                  className={`w-full p-1.5 rounded text-[10px] font-black border outline-none ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                                />
                                <select 
                                  value={editSignalDraft.category} 
                                  onChange={e => setEditSignalDraft(d => ({ ...d, category: e.target.value as ManualSignal['category'] }))}
                                  className={`w-full p-1.5 rounded text-[8px] font-black border outline-none ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                                >
                                  {SIGNAL_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                                <textarea
                                  value={editSignalDraft.forensicRole}
                                  onChange={e => setEditSignalDraft(d => ({ ...d, forensicRole: e.target.value }))}
                                  placeholder="Description / notes..."
                                  className={`w-full h-20 p-1.5 rounded text-[9px] font-medium border outline-none resize-none ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                                />
                                <div className="flex gap-1.5 mt-1.5">
                                  <button onClick={saveEditingSignal} className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded bg-indigo-600 text-white text-[8px] font-black"><Save size={10} /> Save</button>
                                  <button onClick={cancelEditingSignal} className="flex-1 py-1.5 rounded border border-slate-400 text-slate-500 text-[8px] font-black">Cancel</button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => startEditingSignal(sig)}
                                className="min-w-0 flex-1 text-left rounded p-1 -m-1 hover:bg-indigo-500/10 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:ring-inset"
                                title="Click to edit subject or change type"
                              >
                                <div className="flex items-center gap-1 min-w-0">
                                  <p className="text-[10px] font-black truncate">{sig.value}</p>
                                  {sig.autoDetected && getLeanMarkerClass(sig.politicalBias) && (
                                    <span
                                      className={`w-2 h-2 rounded-full flex-shrink-0 ${getLeanMarkerClass(sig.politicalBias)}`}
                                      title={`Auto-detected signal lean: ${sig.politicalBias}`}
                                    />
                                  )}
                                </div>
                                <p className="text-[7px] font-bold text-slate-500 uppercase">{sig.category}</p>
                                {sig.forensicRole?.trim() && (
                                  <p className={`mt-1 text-[9px] leading-snug line-clamp-2 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {sig.forensicRole}
                                  </p>
                                )}
                              </button>
                            )}
                          </div>
                          {!isEditing && (
                            <div className="flex items-center gap-0.5 flex-shrink-0">
                              <button onClick={(e) => { e.stopPropagation(); startEditingSignal(sig); }} className="p-1.5 text-slate-400 hover:text-indigo-500 transition-colors" title="Edit subject"><Pencil size={12} /></button>
                              <button onClick={(e) => { e.stopPropagation(); removeSignal(sig.id); }} className="p-1.5 text-slate-400 hover:text-rose-500 transition-colors" title="Remove"><Trash2 size={12} /></button>
                            </div>
                          )}
                        </div>
                        {!isEditing && (
                        <div className="flex flex-nowrap items-center gap-1.5">
                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            <span className="text-[6px] font-black text-slate-500 uppercase">Lean</span>
                            <select 
                              value={sig.politicalBias ?? 'None'} onChange={e => updateSignal(sig.id, { politicalBias: e.target.value as PoliticalLean })}
                              className={`p-1 rounded text-[7px] font-black border outline-none min-w-0 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                            >
                              {(['None', 'Left', 'Center', 'Right'] as const).map(l => <option key={l} value={l}>{l}</option>)}
                            </select>
                          </div>
                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            <span className="text-[6px] font-black text-slate-500 uppercase">Trust</span>
                            <input 
                              type="number" min={0} max={100} value={sig.trustScore ?? 50}
                              onChange={e => updateSignal(sig.id, { trustScore: Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)) })}
                              className={`w-10 p-1 rounded text-[7px] font-black border outline-none ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                            />
                          </div>
                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            <span className="text-[6px] font-black text-slate-500 uppercase whitespace-nowrap" title="Prior legal convictions">Conv.</span>
                            <select 
                              value={sig.priorConvictions ?? 'Unknown'}
                              onChange={e => updateSignal(sig.id, { priorConvictions: e.target.value as PriorConvictions })}
                              className={`p-1 rounded text-[7px] font-black border outline-none min-w-0 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                              title="Prior legal convictions"
                            >
                              <option value="Unknown">Unk</option>
                              <option value="Yes">Yes</option>
                              <option value="No">No</option>
                            </select>
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePinToRegistry({ id: sig.id, value: sig.value, category: sig.category })}
                            disabled={pinningGlobal === sig.id || isPinned}
                            className={`px-2 py-1 rounded-lg text-[7px] font-black uppercase border disabled:opacity-100 ${
                              isPinned
                                ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-300 cursor-not-allowed'
                                : 'border-indigo-500/50 text-indigo-500 hover:bg-indigo-500/10'
                            }`}
                            title={isPinned
                              ? `Already pinned globally as ${pinnedEntry?.category}`
                              : 'Pin this subject as a global default type for future documents'}
                          >
                            {isPinned
                              ? 'Pinned global'
                              : pinningGlobal === sig.id
                              ? 'Saving…'
                              : 'Pin global'}
                          </button>
                        </div>
                        )}
                      </div>
                    ); })}
                 </div>
              </div>
            ) : sidebarMode === 'intel' ? (
              <div className="space-y-6">
                <div className="space-y-3">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Capture Information Bit</p>
                    <textarea 
                      value={newBit.text} onChange={e => setNewBit({...newBit, text: e.target.value})}
                      placeholder="Capture specific finding..."
                      className={`w-full h-24 p-3 rounded-xl text-[10px] font-medium border outline-none resize-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                    />
                    <div className="flex gap-2">
                      <select 
                        value={newBit.type} onChange={e => setNewBit({...newBit, type: e.target.value as any})}
                        className={`flex-1 p-2 rounded-xl text-[8px] font-black uppercase border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                      >
                        {['Insight', 'Development', 'Crucial', 'Correction', 'Quote'].map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                      <button onClick={handleAddBit} className="p-2 bg-emerald-600 text-white rounded-xl shadow-lg"><Save size={16} /></button>
                    </div>
                 </div>

                 <div className="space-y-2 border-t pt-4 border-slate-500/10">
                    <p className="text-[8px] font-black text-slate-500 uppercase mb-2">Information Streams ({doc.infoFound.length})</p>
                    {doc.infoFound.map(bit => (
                      <div key={bit.id} className={`p-3 rounded-lg border space-y-2 ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-white border-slate-100 shadow-sm'}`}>
                        <div className="flex items-center justify-between">
                           <span className={`px-2 py-0.5 rounded text-[6px] font-black uppercase ${bit.type === 'Crucial' ? 'bg-rose-500 text-white' : 'bg-indigo-500 text-white'}`}>{bit.type}</span>
                           <button onClick={() => removeBit(bit.id)} className="text-slate-400 hover:text-rose-500"><Trash2 size={10} /></button>
                        </div>
                        <p className="text-[10px] font-medium italic leading-relaxed text-slate-600 dark:text-slate-400">"{bit.text}"</p>
                      </div>
                    ))}
                 </div>
              </div>
            ) : sidebarMode === 'events' ? (
              <div className="space-y-6">
                <div className="space-y-3">
                  <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2"><Calendar size={12} /> Events</p>
                  <textarea 
                    value={newEvent.event} onChange={e => setNewEvent({ ...newEvent, event: e.target.value })}
                    placeholder="Event description..."
                    className={`w-full h-20 p-3 rounded-xl text-[10px] font-medium border outline-none resize-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                  />
                  <input 
                    type="date" value={newEvent.date} onChange={e => setNewEvent({ ...newEvent, date: e.target.value })}
                    className={`w-full p-2.5 rounded-xl text-[10px] font-black border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                  />
                  <button onClick={handleAddEvent} className="w-full py-2.5 bg-indigo-600 text-white rounded-xl text-[9px] font-black uppercase shadow-lg flex items-center justify-center gap-2"><Plus size={14} /> Add to timeline</button>
                </div>
                <div className="space-y-2 border-t pt-4 border-slate-500/10">
                  <p className="text-[8px] font-black text-slate-500 uppercase mb-2">Events ({sortedTimeline.length}) — appear in Timeline tab by date</p>
                  {sortedTimeline.map(ev => (
                    <div key={ev.id} className={`p-2.5 rounded-lg border ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-white border-slate-100 shadow-sm'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[9px] font-mono font-bold text-indigo-500">{ev.date}</p>
                          <p className="text-[10px] font-medium leading-snug truncate" title={ev.event}>{ev.event}</p>
                        </div>
                        <button onClick={() => removeEvent(ev.id)} className="text-slate-400 hover:text-rose-500 flex-shrink-0"><Trash2 size={10} /></button>
                      </div>
                    </div>
                  ))}
                  {sortedTimeline.length === 0 && (
                    <p className="text-[8px] text-slate-500 text-center py-4">
                      <span className="uppercase font-black block mb-1">No events yet</span>
                      Click <strong>Process</strong> in the Reader header (or use <strong>Process</strong> in Library) to detect dates and events, or add them above.
                    </p>
                  )}
                </div>
              </div>
            ) : sidebarMode === 'locations' ? (
              <div className="space-y-6">
                <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2"><MapPin size={12} /> Locations</p>
                <p className="text-[8px] text-slate-500">Extracted and tagged locations for this document. View all on the Locations tab.</p>
                <div className="space-y-2">
                  <p className="text-[8px] font-black text-slate-500 uppercase">Add location</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newLocationName}
                      onChange={(e) => setNewLocationName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddLocationFromLocationsTab();
                        }
                      }}
                      placeholder="City, region, site..."
                      className={`flex-1 p-2 rounded-xl text-[10px] font-medium border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                    />
                    <button
                      type="button"
                      onClick={handleAddLocationFromLocationsTab}
                      className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-[8px] font-black uppercase"
                    >
                      Add
                    </button>
                  </div>
                </div>
                <div className="space-y-2 border-t pt-4 border-slate-500/10">
                  <p className="text-[8px] font-black text-slate-500 uppercase mb-2">Detected locations ({readerLocationsCombined.length})</p>
                  {readerLocationsCombined.length === 0 ? (
                    <p className="text-[8px] text-slate-500 uppercase text-center py-4">No locations yet. Run Process to extract, or tag in Signals.</p>
                  ) : (
                    readerLocationsCombined.map((loc, i) => {
                      const rowId = `${loc.source}-${loc.name}-${i}`;
                      const pinnedEntry = getPinnedRegistryEntry(loc.name);
                      const isPinned = Boolean(pinnedEntry);
                      const isSaving = pinningGlobal === rowId;
                      return (
                        <div key={rowId} className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-white border-slate-100 shadow-sm'}`}>
                          <div className="flex items-center gap-2 min-w-0">
                            <MapPin size={12} className="text-rose-500 flex-shrink-0" />
                            <div className="min-w-0">
                              <p className="text-[10px] font-bold truncate">{loc.name}</p>
                              {loc.source === 'extracted' && (loc.lat !== 0 || loc.lng !== 0) ? (
                                <p className="text-[8px] font-mono text-indigo-500">{loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}</p>
                              ) : loc.source === 'tagged' ? (
                                <p className="text-[7px] font-black text-slate-400 uppercase">Tagged</p>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => handlePinToRegistry({ id: rowId, value: loc.name, category: 'Location' })}
                              disabled={isSaving || isPinned}
                              className={`px-2 py-1 rounded-lg text-[7px] font-black uppercase border disabled:opacity-100 ${
                                isPinned
                                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-300 cursor-not-allowed'
                                  : 'border-indigo-500/50 text-indigo-500 hover:bg-indigo-500/10'
                              }`}
                              title={isPinned
                                ? `Already pinned globally as ${pinnedEntry?.category}`
                                : 'Pin this location name as a global Location for future documents'}
                            >
                              {isPinned ? 'Pinned global' : isSaving ? 'Saving…' : 'Pin global'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveLocationEntry(loc)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                              title="Remove this location from this document"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </aside>

        {/* CONTENT AREA — zoom on scroll container so scroll size and panning work correctly */}
        <div
          ref={scrollContainerRef}
          onMouseDown={startPdfDrag}
          onMouseMove={movePdfDrag}
          onMouseUp={endPdfDrag}
          onMouseLeave={endPdfDrag}
          className={`flex-1 overflow-y-auto overflow-x-auto scrollbar-hide ${
            viewMode === 'source'
              ? isDraggingPdf
                ? 'cursor-grabbing select-none'
                : 'cursor-grab'
              : ''
          } ${isDarkMode ? 'bg-slate-950' : 'bg-slate-50'}`}
        >
          <div
            className={`${viewMode === 'source' ? 'mx-auto py-6 md:py-12 px-4 md:px-8' : 'max-w-3xl mx-auto py-6 md:py-12 px-4 md:px-8'}`}
            style={
              viewMode === 'source'
                ? ({
                    width: `${docZoom}%`,
                    maxWidth: 'none',
                    minWidth: docZoom > 100 ? `${docZoom}%` : undefined,
                  } as React.CSSProperties)
                : ({
                    transform: `scale(${docZoom / 100})`,
                    transformOrigin: 'top center',
                  } as React.CSSProperties)
            }
          >
            {offlineLlmLoading && offlineLlmProgress && (
              <div className={`mb-6 p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'}`}>
                <p className="text-[10px] font-bold text-slate-500 uppercase mb-2">Loading model / inference</p>
                <p className="text-sm text-slate-600 dark:text-slate-400">{offlineLlmProgress.text}</p>
                {offlineLlmProgress.progress > 0 && (
                  <div className="mt-2 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div className="h-full bg-violet-500 rounded-full transition-all" style={{ width: `${Math.min(100, offlineLlmProgress.progress * 100)}%` }} />
                  </div>
                )}
              </div>
            )}
            {offlineLlmResult && !offlineLlmLoading && (
              <div className={`mb-6 p-6 rounded-2xl border shadow-lg ${isDarkMode ? 'bg-slate-900 border-violet-500/30' : 'bg-white border-violet-200'}`}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xs font-black uppercase tracking-widest text-violet-600 dark:text-violet-400 flex items-center gap-2"><Cpu size={14} /> Offline LLM (3B fully abliterated)</h3>
                  <button onClick={() => setOfflineLlmResult(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1"><X size={16} /></button>
                </div>
                <OfflineLlmResultView data={offlineLlmResult} isDarkMode={isDarkMode} />
              </div>
            )}
            
            <div className={`p-6 md:p-12 rounded-3xl md:rounded-[3rem] border shadow-2xl transition-all ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'}`}>
              <div className="space-y-8 md:space-y-12">
                 {viewMode === 'transcript' ? (
                   showTranslated && !doc.translatedText ? (
                     <div className={`py-8 rounded-2xl border ${isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                       <p className="text-sm text-center text-slate-500 dark:text-slate-400 mb-4">No translation yet. Enable &quot;Auto-translate Tagalog docs&quot; in Settings and run Process, or click <strong>Translate this doc</strong> above.</p>
                       <p className="text-[10px] text-center text-slate-400">Offline NLLB (Tagalog → English). First run may download the model.</p>
                     </div>
                  ) : sideBySideTranslation && doc.translatedText ? (
                     <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                       <div>
                         <p className="text-[9px] font-black uppercase text-slate-500 mb-2">Original</p>
                         {doc.textContent.split('[PAGE').map((chunk, i) => {
                           if (!chunk.trim()) return null;
                           const pageMatch = chunk.match(/^ (\d+)\]/);
                           const pageNum = pageMatch ? pageMatch[1] : i;
                           return (
                             <div key={i} className="relative mb-4">
                               <div className="text-[10px] font-black text-indigo-500/40 font-mono mb-1">Page {pageNum}</div>
                               <div className={`whitespace-pre-wrap font-sans text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                                 {chunk.replace(/^ \d+\]/, '').trim()}
                               </div>
                             </div>
                           );
                         })}
                       </div>
                       <div>
                         <p className="text-[9px] font-black uppercase text-amber-600 dark:text-amber-400 mb-2">Translated (English)</p>
                         <div className={`whitespace-pre-wrap font-sans text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                           {doc.translatedText}
                         </div>
                       </div>
                     </div>
                   ) : editingOcrText ? (
                     <div className="space-y-2">
                       <p className="text-[9px] font-black uppercase text-slate-500 mb-1">
                         Clean extracted text (edits affect Process / Deep Scan)
                       </p>
                       <textarea
                         value={editedOcrText ?? doc.textContent}
                         onChange={(e) => setEditedOcrText(e.target.value)}
                         className={`w-full min-h-[18rem] rounded-2xl p-4 text-sm md:text-base leading-relaxed font-mono outline-none border resize-y ${
                           isDarkMode ? 'bg-slate-950 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
                         }`}
                       />
                       <div className="flex items-center justify-between gap-2 flex-wrap">
                         <p className="text-[8px] text-slate-500">
                           Remove boilerplate / noise here, then re-run local analysis for cleaner entities and signals.
                         </p>
                         <button
                           type="button"
                           disabled={savingOcrEdits}
                           onClick={async () => {
                             if (!editedOcrText || editedOcrText === doc.textContent) return;
                             setSavingOcrEdits(true);
                             try {
                               const updated: DocumentData = { ...doc, textContent: editedOcrText };
                               onUpdateDoc(updated);
                               if (onDeepScan) {
                                 await onDeepScan(updated);
                               }
                               setEditingOcrText(false);
                             } finally {
                               setSavingOcrEdits(false);
                             }
                           }}
                           className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-[9px] font-black uppercase tracking-widest disabled:opacity-60"
                         >
                           {savingOcrEdits ? 'Saving…' : 'Save & Re-run Process'}
                         </button>
                       </div>
                     </div>
                   ) : (
                     (() => {
                       const content = showTranslated && doc.translatedText ? doc.translatedText : doc.textContent;
                       return content.split('[PAGE').map((chunk, i) => {
                         if (!chunk.trim()) return null;
                         const pageMatch = chunk.match(/^ (\d+)\]/);
                         const pageNum = pageMatch ? pageMatch[1] : i;
                         return (
                           <div key={i} id={`page-marker-${pageNum}`} className="relative">
                             <div className="absolute -left-4 md:-left-12 top-0 text-[10px] font-black text-indigo-500/40 font-mono">{pageNum}</div>
                             <div className={`whitespace-pre-wrap font-sans text-sm md:text-base leading-relaxed tracking-tight ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                               {chunk.replace(/^ \d+\]/, '').trim()}
                             </div>
                           </div>
                         );
                       });
                     })()
                   )
                 ) : (
                   doc.pagePreviews.map((p, i) => (
                     <div key={i} id={`page-image-${i+1}`} className="w-full rounded-2xl border-2 shadow-xl overflow-hidden dark:border-slate-800">
                       <img src={p} className="w-full h-auto" draggable={false} />
                       <div className="bg-slate-900 text-white text-[10px] font-black p-2 text-center uppercase tracking-[0.2em]">Source Capture • Page {i+1}</div>
                     </div>
                   ))
                 )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default ReaderView;

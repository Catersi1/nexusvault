
import React from 'react';
import { useReaderSession } from '../hooks/useReaderSession';
import { OfflineLlmResultView } from './reader/OfflineLlmResultView';
import { ReaderSignalsPanel } from './reader/ReaderSignalsPanel';
import { SIGNAL_CATEGORIES } from './reader/readerConstants';
import { 
  FileText, ArrowLeft, BookOpen, User, Globe, Building, Fingerprint, 
  Plus, CheckCircle2, Info, ListCheck, Milestone, MapPin, Search, FileSearch, Menu, X,
  ShieldCheck, Zap, Hash, Database, Trash2, Save, ScanLine, Loader2, Calendar, Pencil, ZoomIn, ZoomOut, Cpu, AlertTriangle, Languages, Columns
} from 'lucide-react';
import { DocumentData, ManualSignal, InformationBit, InfoBitType, PoliticalLean, PriorConvictions, ForensicWiki, TimelineEvent, EntityRegistry } from '../types';
import { GeminiService } from '../services/geminiService';
import { translateTagalogToEnglish } from '../services/TranslationService';
import { isWebLlmEnabled } from '../services/ollamaService';
import { VaultService } from '../services/vaultService';
import { normalizeRegistryKey } from '../utils/entityRegistryUtils';
import {
  suppressionsAfterRemovingExtractedLocation,
  suppressionsAfterRemovingSignal,
  suppressionsAfterRemovingTaggedLocation,
  suppressionsAfterRemovingTimelineEvent,
} from '../utils/reprocessSuppressions';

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

const ReaderView: React.FC<Props> = (props) => {
  const session = useReaderSession(props);
  if (!session.doc) return <div className="p-20 text-center opacity-40 uppercase font-black tracking-widest">Registry Locked</div>;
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
  } = session;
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
           {isWebLlmEnabled() && doc.status === 'complete' && doc.textContent?.trim() && (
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
              <ReaderSignalsPanel session={session} />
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

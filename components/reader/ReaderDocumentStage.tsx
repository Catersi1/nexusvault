import React from 'react';
import type { DocumentData } from '../../types';
import type { ReaderSession } from '../../hooks/useReaderSession';

export function ReaderDocumentStage({ session }: { session: ReaderSession }) {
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
                       <label htmlFor="reader-ocr-text" className="text-[9px] font-black uppercase text-slate-500 mb-1 block">
                         Clean extracted text (edits affect Process / Deep Scan)
                       </label>
                       <textarea
                         id="reader-ocr-text"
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
                       <img src={p} alt={`Page ${i + 1} of ${doc.title}`} className="w-full h-auto" draggable={false} />
                       <div className="bg-slate-900 text-white text-[10px] font-black p-2 text-center uppercase tracking-[0.2em]">Source Capture • Page {i+1}</div>
                     </div>
                   ))
                 )}
              </div>
            </div>
  );
}

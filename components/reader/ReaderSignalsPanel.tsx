import React from 'react';
import {
  Plus, Trash2, Save, Pencil, User, Globe, Building, Fingerprint, Hash, Database, ShieldCheck, Search, FileSearch, X,
} from 'lucide-react';
import type { ManualSignal, PoliticalLean, PriorConvictions } from '../../types';
import type { ReaderSession } from '../../hooks/useReaderSession';
import { SIGNAL_CATEGORIES } from './readerConstants';

export function ReaderSignalsPanel({ session }: { session: ReaderSession }) {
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
              <div className="space-y-6">
                 <form
                   className="space-y-3"
                   onSubmit={(event) => {
                     event.preventDefault();
                     handleAddSignal();
                   }}
                 >
                    <label htmlFor="reader-signal-name" className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Tag Signal</label>
                    <input
                      id="reader-signal-name"
                      value={newSignal.value} onChange={e => setNewSignal({...newSignal, value: e.target.value})}
                      placeholder="Name, title, or record..."
                      className={`w-full p-2.5 rounded-xl text-[10px] font-black border outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                    />
                    <label htmlFor="reader-signal-role" className="sr-only">Why this signal matters</label>
                    <textarea
                      id="reader-signal-role"
                      value={newSignal.forensicRole}
                      onChange={e => setNewSignal({ ...newSignal, forensicRole: e.target.value })}
                      placeholder="Description / why this matters..."
                      className={`w-full h-20 p-2.5 rounded-xl text-[10px] font-medium border outline-none resize-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                    />
                    <div className="flex gap-2">
                      <label htmlFor="reader-signal-category" className="sr-only">Signal category</label>
                      <select
                        id="reader-signal-category"
                        value={newSignal.category} onChange={e => setNewSignal({...newSignal, category: e.target.value as ManualSignal['category']})}
                        className={`flex-1 p-2 rounded-xl text-[8px] font-black uppercase border outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                      >
                        {SIGNAL_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <button type="submit" aria-label="Add signal" className="p-2 bg-indigo-600 text-white rounded-xl shadow-lg focus-visible:ring-2 focus-visible:ring-indigo-400"><Plus size={16} /></button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="reader-signal-lean" className="text-[7px] font-black text-slate-500 uppercase block mb-1">Political lean</label>
                        <select
                          id="reader-signal-lean"
                          value={newSignal.politicalBias} onChange={e => setNewSignal({...newSignal, politicalBias: e.target.value as PoliticalLean})}
                          className={`w-full p-2 rounded-lg text-[8px] font-black border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                        >
                          {(['None', 'Left', 'Center', 'Right'] as const).map(l => <option key={l} value={l}>{l}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="reader-signal-trust" className="text-[7px] font-black text-slate-500 uppercase block mb-1">Trust (0–100)</label>
                        <input
                          id="reader-signal-trust"
                          type="number" min={0} max={100} value={newSignal.trustScore}
                          onChange={e => setNewSignal({...newSignal, trustScore: Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0))})}
                          className={`w-full p-2 rounded-lg text-[8px] font-black border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                        />
                      </div>
                    </div>
                 </form>

                 {/* Manual publisher / author override */}
                 <div className="space-y-2 border-t pt-4 border-slate-500/10">
                   <p className="text-[8px] font-black text-slate-500 uppercase">Document source fields</p>
                   <div className="space-y-2">
                     <div>
                       <label htmlFor="reader-doc-title" className="text-[7px] font-black text-slate-500 uppercase block mb-1">Document title</label>
                       <input
                         id="reader-doc-title"
                         type="text"
                         value={doc.title ?? ''}
                         onChange={(e) => onUpdateDoc({ ...doc, title: e.target.value })}
                         placeholder="Detected or assigned document title…"
                         className={`w-full p-2 rounded-xl text-[10px] font-medium border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200 shadow-inner'}`}
                       />
                     </div>
                     <div>
                       <label htmlFor="reader-doc-lean" className="text-[7px] font-black text-slate-500 uppercase block mb-1">Document political lean</label>
                       <select
                         id="reader-doc-lean"
                         value={doc.docBias ?? 'None'}
                         onChange={(e) => onUpdateDoc({ ...doc, docBias: e.target.value as PoliticalLean })}
                         className={`w-full p-2 rounded-xl text-[8px] font-black uppercase border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
                       >
                         {(['None', 'Left', 'Center', 'Right'] as const).map((lean) => <option key={lean} value={lean}>{lean}</option>)}
                       </select>
                     </div>
                     <div>
                       <label htmlFor="reader-publisher" className="text-[7px] font-black text-slate-500 uppercase flex items-center gap-1 mb-1">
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
                           id="reader-publisher"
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
                             aria-label={editingLockedPublisher ? 'Lock publisher' : 'Edit publisher'}
                             title={editingLockedPublisher ? 'Lock corrected publisher and return to acknowledged orange state' : 'Temporarily unlock auto-detected publisher for editing'}
                           >
                             {editingLockedPublisher ? 'Lock' : 'Edit'}
                           </button>
                         )}
                         <select
                           aria-label="Publisher political lean"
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
                       <label htmlFor="reader-author" className="text-[7px] font-black text-slate-500 uppercase flex items-center gap-1 mb-1">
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
                           id="reader-author"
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
                             aria-label={editingLockedAuthor ? 'Lock author' : 'Edit author'}
                             title={editingLockedAuthor ? 'Lock corrected author and return to acknowledged orange state' : 'Temporarily unlock auto-detected author for editing'}
                           >
                             {editingLockedAuthor ? 'Lock' : 'Edit'}
                           </button>
                         )}
                         <select
                           aria-label="Author political lean"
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
                                  <button type="button" onClick={saveEditingSignal} className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded bg-indigo-600 text-white text-[8px] font-black"><Save size={10} /> Save</button>
                                  <button type="button" onClick={cancelEditingSignal} className="flex-1 py-1.5 rounded border border-slate-400 text-slate-500 text-[8px] font-black">Cancel</button>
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
                              <button type="button" aria-label={`Edit ${sig.value}`} onClick={(e) => { e.stopPropagation(); startEditingSignal(sig); }} className="p-1.5 text-slate-400 hover:text-indigo-500 transition-colors focus-visible:ring-2 focus-visible:ring-indigo-400" title="Edit subject"><Pencil size={12} /></button>
                              <button type="button" aria-label={`Remove ${sig.value}`} onClick={(e) => { e.stopPropagation(); removeSignal(sig.id); }} className="p-1.5 text-slate-400 hover:text-rose-500 transition-colors focus-visible:ring-2 focus-visible:ring-rose-400" title="Remove"><Trash2 size={12} /></button>
                            </div>
                          )}
                        </div>
                        {!isEditing && (
                        <div className="flex flex-nowrap items-center gap-1.5">
                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            <span className="text-[6px] font-black text-slate-500 uppercase">Lean</span>
                            <select
                              aria-label={`Political lean for ${sig.value}`}
                              value={sig.politicalBias ?? 'None'} onChange={e => updateSignal(sig.id, { politicalBias: e.target.value as PoliticalLean })}
                              className={`p-1 rounded text-[7px] font-black border outline-none min-w-0 ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                            >
                              {(['None', 'Left', 'Center', 'Right'] as const).map(l => <option key={l} value={l}>{l}</option>)}
                            </select>
                          </div>
                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            <span className="text-[6px] font-black text-slate-500 uppercase">Trust</span>
                            <input
                              aria-label={`Trust score for ${sig.value}`}
                              type="number" min={0} max={100} value={sig.trustScore ?? 50}
                              onChange={e => updateSignal(sig.id, { trustScore: Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)) })}
                              className={`w-10 p-1 rounded text-[7px] font-black border outline-none ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                            />
                          </div>
                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            <span className="text-[6px] font-black text-slate-500 uppercase whitespace-nowrap" title="Prior legal convictions">Conv.</span>
                            <select
                              aria-label={`Prior convictions for ${sig.value}`}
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
  );
}

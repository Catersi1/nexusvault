
import React, { useState, useMemo, useRef, useLayoutEffect, useCallback, useDeferredValue } from 'react';
import { 
  Search, FileText, Loader2, ChevronRight, 
  UploadCloud, FolderPlus, Sparkles, Cpu, 
  Activity, Hash, Info, Zap, Database, ShieldCheck, Scale, ScanLine, CheckCircle2, Download, Upload, Calendar
} from 'lucide-react';
import { DocumentData, DocumentRelevanceTag } from '../types';

const LIBRARY_COL_WIDTHS_KEY = 'nexus_library_col_widths_v1';
const DEFAULT_FILE_COL_PX = 168; // ~10.5rem
const DEFAULT_IMPORTANCE_COL_PX = 152;
const FILE_COL_MIN = 96;
const FILE_COL_MAX = 520;
const IMPORTANCE_COL_MIN = 100;
const IMPORTANCE_COL_MAX = 280;

function readLibraryColumnWidths(): { file: number; importance: number } {
  try {
    const raw = localStorage.getItem(LIBRARY_COL_WIDTHS_KEY);
    if (!raw) return { file: DEFAULT_FILE_COL_PX, importance: DEFAULT_IMPORTANCE_COL_PX };
    const p = JSON.parse(raw) as { file?: number; importance?: number };
    const file = typeof p.file === 'number' ? p.file : DEFAULT_FILE_COL_PX;
    const importance = typeof p.importance === 'number' ? p.importance : DEFAULT_IMPORTANCE_COL_PX;
    return {
      file: Math.min(FILE_COL_MAX, Math.max(FILE_COL_MIN, file)),
      importance: Math.min(IMPORTANCE_COL_MAX, Math.max(IMPORTANCE_COL_MIN, importance)),
    };
  } catch {
    return { file: DEFAULT_FILE_COL_PX, importance: DEFAULT_IMPORTANCE_COL_PX };
  }
}

function persistLibraryColumnWidths(file: number, importance: number) {
  try {
    localStorage.setItem(LIBRARY_COL_WIDTHS_KEY, JSON.stringify({ file, importance }));
  } catch {
    /* ignore */
  }
}

function ColumnResizeHandle({
  isDarkMode,
  onPointerDown,
  onDoubleClick,
}: {
  isDarkMode: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onDoubleClick: (e: React.MouseEvent) => void;
}) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize column"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onPointerDown(e);
      }}
      onDoubleClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDoubleClick(e);
      }}
      className={`absolute right-0 top-0 z-40 h-full w-3 -mr-1.5 cursor-col-resize select-none rounded-sm border border-transparent transition-colors ${
        isDarkMode ? 'hover:bg-indigo-400/25 active:bg-indigo-400/40' : 'hover:bg-indigo-500/20 active:bg-indigo-500/35'
      }`}
      style={{ touchAction: 'none' }}
      title="Drag to resize column · double-click to reset width"
    />
  );
}

/** Show only the file name (no path) in the library list */
function getFileName(title: string): string {
  const normalized = title.replace(/\\/g, '/');
  const parts = normalized.split('/');
  return parts[parts.length - 1] || title;
}

interface Props {
  documents: DocumentData[];
  onSelect: (doc: DocumentData) => void;
  onRead: (doc: DocumentData) => void;
  onUpload: () => void;
  onFolderUpload: () => void;
  onRestore: () => void;
  onExport: () => void;
  onExportCSV: () => void;
  onImport: () => void;
  onUpdateDoc: (doc: DocumentData) => void;
  onInitialize: (docId: string) => void;
  onDeepScan: (doc: DocumentData) => void;
  onNeuralLink?: (doc: DocumentData) => void;
  onRunAiScan?: (doc: DocumentData) => void;
  onFullPipeline?: (doc: DocumentData) => void;
  onBatchProcess: () => void;
  uploading: boolean;
  nlpRunningDocId?: string | null;
  runAiRunningDocId?: string | null;
  runAiProgress?: number;
  statusMessage?: string;
  isDarkMode: boolean;
  vaultDetected: boolean;
  suppressedCount: number;
  /** Scroll position between tab visits; ref updates do not re-render the app. */
  libraryScrollTopRef?: React.MutableRefObject<number>;
}

const RELEVANCE_OPTIONS: { value: '' | DocumentRelevanceTag; label: string }[] = [
  { value: '', label: '—' },
  { value: 'related', label: 'Related' },
  { value: 'somewhat_related', label: 'Somewhat related' },
  { value: 'unrelated_but_relevant', label: 'Unrelated but relevant' },
];

// Optimization: Memoized individual row component to prevent full table re-renders
const LibraryRow = React.memo(({
doc, vaultNumber, onSelect, onFullPipeline, onUpdateDoc, nlpRunningDocId, runAiRunningDocId, runAiProgress, isDarkMode, fileColumnWidthPx
}: {
  doc: DocumentData,
  /** 1-based stable index in the vault registry (non-zero-size docs), for navigation / recall */
  vaultNumber: number,
  onSelect: (doc: DocumentData) => void,
  onFullPipeline?: (doc: DocumentData) => void,
  onUpdateDoc?: (doc: DocumentData) => void,
  nlpRunningDocId?: string | null,
  runAiRunningDocId?: string | null,
  runAiProgress?: number,
  isDarkMode: boolean,
  fileColumnWidthPx: number,
}) => {
  const runPipeline = (e: React.MouseEvent) => {
    e.stopPropagation();
    onFullPipeline?.(doc);
  };
  const toggleHumanCheck = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextApproved = !doc.isApproved;
    onUpdateDoc?.({
      ...doc,
      isApproved: nextApproved,
      approvedAt: nextApproved ? new Date().toISOString() : undefined,
    });
  };
  const toggleAnalysisVerified = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextVerified = !doc.isAnalysisVerified;
    onUpdateDoc?.({
      ...doc,
      isAnalysisVerified: nextVerified,
      analysisVerifiedAt: nextVerified ? new Date().toISOString() : undefined,
    });
  };
  const toggleIntelReviewed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !doc.intelHumanReviewed;
    onUpdateDoc?.({
      ...doc,
      intelHumanReviewed: next,
      intelHumanReviewedAt: next ? new Date().toISOString() : undefined,
    });
  };
  const toggleEventsReviewed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !doc.eventsHumanReviewed;
    onUpdateDoc?.({
      ...doc,
      eventsHumanReviewed: next,
      eventsHumanReviewedAt: next ? new Date().toISOString() : undefined,
    });
  };
  const handleRelevanceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    e.stopPropagation();
    const value = e.target.value as '' | DocumentRelevanceTag;
    onUpdateDoc?.({ ...doc, relevanceTag: value || undefined });
  };
  return (
    <tr
      className={`group transition-all ${isDarkMode ? 'hover:bg-slate-800/40' : 'hover:bg-indigo-50/20'}`}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 88px' }}
    >
      <td
        className="px-2 sm:px-3 py-3 cursor-pointer align-middle"
        style={{ width: fileColumnWidthPx, maxWidth: fileColumnWidthPx, minWidth: fileColumnWidthPx }}
        onClick={() => doc.status === 'complete' && onSelect(doc)}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 bg-indigo-500/10 text-indigo-500 rounded-lg flex-shrink-0 group-hover:scale-110 group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-sm">
             <FileText size={14} />
          </div>
          <div className="min-w-0 flex-1 overflow-hidden">
            <p className="text-xs font-black truncate leading-tight tracking-tight" title={getFileName(doc.title)}>{getFileName(doc.title)}</p>
            <div className="flex flex-wrap items-center gap-2 mt-1 opacity-70">
               <span className="text-[7px] font-black uppercase tracking-widest bg-slate-500/5 px-1.5 py-0.5 rounded border border-slate-500/10">{doc.size}</span>
               <span className="text-[7px] text-slate-300 hidden md:inline">•</span>
               <span className={`text-[7px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded border ${
                 doc.docCategory === 'Unclassified' ? 'text-slate-500 bg-slate-500/5 border-slate-500/10' : 'text-indigo-500 bg-indigo-500/5 border-indigo-500/10'
               }`}>
                  {doc.docCategory || 'Unclassified'}
               </span>
            </div>
            <p
              className={`mt-1 text-[7px] font-mono font-black tabular-nums tracking-tight ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}
              title={`Vault #${vaultNumber} — search with #${vaultNumber} (or ${vaultNumber}) to jump here`}
            >
              Vault #{vaultNumber.toLocaleString()}
            </p>
          </div>
        </div>
      </td>

      <td className="px-2 py-3 text-center align-middle whitespace-nowrap min-w-[5.25rem]">
         {runAiRunningDocId === doc.id ? (
           <div className="inline-flex flex-col items-center gap-0.5 px-1.5 py-1 bg-violet-500/10 text-violet-500 rounded-lg border border-violet-500/20">
             <Loader2 size={11} className="animate-spin flex-shrink-0" />
             <span className="text-[7px] font-black uppercase tracking-wider leading-none">AI {runAiProgress ?? 0}%</span>
           </div>
         ) : nlpRunningDocId === doc.id ? (
           <div className="inline-flex flex-col items-center gap-0.5 px-1.5 py-1 bg-indigo-500/10 text-indigo-500 rounded-lg border border-indigo-500/20">
             <Loader2 size={11} className="animate-spin flex-shrink-0" />
             <span className="text-[7px] font-black uppercase tracking-wider leading-none">NLP</span>
           </div>
         ) : doc.status === 'processing' ? (
           <div className="inline-flex flex-col items-center gap-0.5 px-1.5 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-lg border border-amber-500/20">
             <Loader2 size={11} className="animate-spin flex-shrink-0" />
             <span className="text-[7px] font-black uppercase tracking-wider leading-none">OCR {doc.ocrProgress ?? 0}%</span>
           </div>
         ) : onFullPipeline ? (
           doc.hasAiAnalysis ? (
             <button
               onClick={runPipeline}
               className="inline-flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-w-[4.25rem] bg-slate-600 hover:bg-slate-500 dark:bg-slate-500 dark:hover:bg-slate-400 text-white rounded-lg text-[7px] font-black uppercase tracking-wider shadow transition-all border border-slate-500/50"
               title="Reprocess this document (NLP → AI)"
             >
               <Zap size={12} className="shrink-0" />
               <span className="leading-none">Redo</span>
             </button>
           ) : (
             <button
               onClick={runPipeline}
               className="inline-flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-w-[4.25rem] bg-gradient-to-br from-amber-600 via-indigo-600 to-violet-600 hover:from-amber-500 hover:via-indigo-500 hover:to-violet-500 text-white rounded-lg text-[7px] font-black uppercase tracking-wider shadow-md transition-all"
               title="Run OCR → NLP → AI in one go"
             >
               <Zap size={12} className="shrink-0" />
               <span className="leading-none">Process</span>
             </button>
           )
         ) : (
           <span className="text-[7px] text-slate-500 font-bold uppercase tracking-widest opacity-40">—</span>
         )}
      </td>

      <td className="px-2 py-3 text-center hidden md:table-cell align-middle whitespace-nowrap">
         {doc.hotWords.length > 0 ? (
           <div className="flex items-center justify-center gap-1 text-amber-500">
             <Hash size={10} />
             <span className="text-[9px] font-black">{doc.hotWords.length}</span>
           </div>
         ) : (
           <span className="text-[7px] text-slate-400 font-bold opacity-30">NONE</span>
         )}
      </td>

      <td className="px-2 py-3 text-center hidden md:table-cell align-middle whitespace-nowrap">
         <div className="flex flex-col items-center gap-0.5">
            <div className={`w-1.5 h-1.5 rounded-full ${doc.status === 'complete' ? 'bg-emerald-500' : 'bg-amber-500'} ${doc.status === 'processing' ? 'animate-pulse' : ''}`}></div>
            <span className="text-[7px] font-black text-slate-500 uppercase tracking-wider leading-none max-w-[4rem] truncate">{doc.status}</span>
         </div>
      </td>

      <td className="px-1.5 py-3 text-center hidden md:table-cell align-middle" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={toggleHumanCheck}
          className={`inline-flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 min-w-[3.25rem] max-w-[4rem] rounded-lg text-[7px] font-black uppercase tracking-wider border transition-all leading-none ${
            doc.isApproved
              ? 'bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-300'
              : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:bg-amber-500/10 hover:border-amber-500/30 hover:text-amber-500'
          }`}
          title={doc.isApproved ? 'Marked as human checked document' : 'Mark this document as human checked'}
        >
          <CheckCircle2 size={12} className="shrink-0" />
          <span>{doc.isApproved ? 'Done' : 'Check'}</span>
        </button>
      </td>

      <td className="px-1.5 py-3 text-center hidden md:table-cell align-middle" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={toggleAnalysisVerified}
          className={`inline-flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 min-w-[3.25rem] max-w-[4rem] rounded-lg text-[7px] font-black uppercase tracking-wider border transition-all leading-none ${
            doc.isAnalysisVerified
              ? 'bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-300'
              : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:bg-amber-500/10 hover:border-amber-500/30 hover:text-amber-500'
          }`}
          title={doc.isAnalysisVerified ? 'Marked as human analysis verified' : 'Mark this document as human analysis verified'}
        >
          <CheckCircle2 size={12} className="shrink-0" />
          <span>{doc.isAnalysisVerified ? 'Done' : 'Check'}</span>
        </button>
      </td>

      <td className="px-1.5 py-3 text-center hidden md:table-cell align-middle" onClick={e => e.stopPropagation()}>
        <div className="flex flex-col items-center gap-0.5">
          <button
            type="button"
            onClick={toggleIntelReviewed}
            className={`inline-flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 min-w-[3.25rem] max-w-[4rem] rounded-lg text-[7px] font-black uppercase tracking-wider border transition-all leading-none ${
              doc.intelHumanReviewed
                ? 'bg-sky-500/15 border-sky-500/50 text-sky-600 dark:text-sky-300'
                : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:bg-sky-500/10 hover:border-sky-500/30 hover:text-sky-400'
            }`}
            title={
              doc.intelHumanReviewed
                ? `Intel stream reviewed${doc.intelHumanReviewedAt ? ` · ${new Date(doc.intelHumanReviewedAt).toLocaleString()}` : ''}`
                : 'Mark Reader intel (info bits) as human-reviewed'
            }
          >
            <Info size={12} className="shrink-0" />
            <span>{doc.intelHumanReviewed ? 'Done' : 'Review'}</span>
          </button>
          <span className="text-[6px] font-bold text-slate-500 tabular-nums leading-none">({doc.infoFound?.length ?? 0})</span>
        </div>
      </td>

      <td className="px-1.5 py-3 text-center hidden md:table-cell align-middle" onClick={e => e.stopPropagation()}>
        <div className="flex flex-col items-center gap-0.5">
          <button
            type="button"
            onClick={toggleEventsReviewed}
            className={`inline-flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 min-w-[3.25rem] max-w-[4rem] rounded-lg text-[7px] font-black uppercase tracking-wider border transition-all leading-none ${
              doc.eventsHumanReviewed
                ? 'bg-violet-500/15 border-violet-500/50 text-violet-600 dark:text-violet-300'
                : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:bg-violet-500/10 hover:border-violet-500/30 hover:text-violet-400'
            }`}
            title={
              doc.eventsHumanReviewed
                ? `Timeline / events reviewed${doc.eventsHumanReviewedAt ? ` · ${new Date(doc.eventsHumanReviewedAt).toLocaleString()}` : ''}`
                : 'Mark Reader timeline / events as human-reviewed'
            }
          >
            <Calendar size={12} className="shrink-0" />
            <span>{doc.eventsHumanReviewed ? 'Done' : 'Review'}</span>
          </button>
          <span className="text-[6px] font-bold text-slate-500 tabular-nums leading-none">({doc.timeline?.length ?? 0})</span>
        </div>
      </td>

      {/* KG column: mark this document for Knowledge Graph extraction */}
      <td className="px-1.5 py-3 text-center hidden md:table-cell align-middle" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onUpdateDoc?.({ ...doc, includeInKg: !doc.includeInKg })}
          className={`inline-flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 min-w-[3rem] rounded-lg text-[7px] font-black uppercase tracking-wider border ${
            doc.includeInKg
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
              : 'bg-slate-800/40 border-slate-700 text-slate-400'
          }`}
          title="Toggle inclusion of this document in Knowledge Graph extraction"
        >
          <ScanLine size={12} className="shrink-0" />
          <span className="leading-none">{doc.includeInKg ? 'ON' : 'OFF'}</span>
        </button>
      </td>

      <td className="px-2 py-3 align-middle min-w-0" onClick={e => e.stopPropagation()}>
         <select
           value={doc.relevanceTag ?? ''}
           onChange={handleRelevanceChange}
           title="Document importance / relevance"
           className={`w-full min-w-0 px-2 py-1.5 rounded-lg text-[9px] font-bold border outline-none cursor-pointer ${
             doc.relevanceTag === 'related' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400' :
             doc.relevanceTag === 'somewhat_related' ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400' :
             doc.relevanceTag === 'unrelated_but_relevant' ? 'bg-slate-500/10 border-slate-500/30 text-slate-600 dark:text-slate-400' :
             isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-400' : 'bg-slate-100 border-slate-200 text-slate-600'
           }`}
         >
           {RELEVANCE_OPTIONS.map(opt => (
             <option key={opt.value || 'none'} value={opt.value}>{opt.label}</option>
           ))}
         </select>
      </td>

      <td className="px-3 sm:px-4 py-3 text-right align-middle whitespace-nowrap">
         <div className="flex items-center justify-end gap-2">
          {doc.status === 'pending' ? (
            <button onClick={(e) => { e.stopPropagation(); onFullPipeline?.(doc); }} className="px-4 py-1.5 bg-slate-900 text-white dark:bg-white dark:text-slate-900 rounded-lg text-[9px] font-black uppercase tracking-widest shadow hover:scale-105 active:scale-95 transition-all">
              Process
            </button>
          ) : doc.status === 'processing' ? (
            <div className="flex items-center gap-2 pr-2">
                <Loader2 size={12} className="animate-spin text-indigo-500" />
                <span className="text-[7px] font-black text-indigo-500 uppercase">{doc.ocrProgress}%</span>
            </div>
          ) : (
            <button onClick={(e) => { e.stopPropagation(); onSelect(doc); }} className="p-2 bg-indigo-600 text-white rounded-lg shadow-lg hover:scale-110 active:scale-90 transition-all">
                <ChevronRight size={14} />
            </button>
          )}
         </div>
      </td>
    </tr>
  );
});

const LibraryView: React.FC<Props> = ({ 
  documents, onSelect, onUpload, onFolderUpload, onRestore, onExport, onImport, onInitialize, onDeepScan, onNeuralLink, onRunAiScan, onFullPipeline, onBatchProcess, onUpdateDoc, uploading, nlpRunningDocId, runAiRunningDocId, runAiProgress, isDarkMode, libraryScrollTopRef
}) => {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const nonZeroDocs = useMemo(() => documents.filter(doc => parseFloat(doc.size) > 0), [documents]);

  const vaultNumberByDocId = useMemo(() => {
    const m = new Map<string, number>();
    nonZeroDocs.forEach((d, i) => m.set(d.id, i + 1));
    return m;
  }, [nonZeroDocs]);

  const filteredDocs = useMemo(() => {
    const raw = deferredSearch.trim();
    const q = raw.toLowerCase();
    if (!q) return nonZeroDocs;

    const numericOnly = raw.replace(/^#\s*/, '').trim();
    if (/^\d+$/.test(numericOnly)) {
      const n = parseInt(numericOnly, 10);
      if (n >= 1 && n <= nonZeroDocs.length) {
        const doc = nonZeroDocs[n - 1];
        return doc ? [doc] : [];
      }
    }

    return nonZeroDocs.filter(doc =>
      doc.title.toLowerCase().includes(q) ||
      (doc.docCategory && doc.docCategory.toLowerCase().includes(q))
    );
  }, [nonZeroDocs, deferredSearch]);

  const stats = useMemo(() => ({
    total: nonZeroDocs.length,
    complete: nonZeroDocs.filter(d => d.status === 'complete').length,
    pending: nonZeroDocs.filter(d => d.status === 'pending').length
  }), [nonZeroDocs]);

  const verdictStats = useMemo(() => {
    const withVerdict = nonZeroDocs.filter(d => d.verdictSlant != null && d.verdictSlant !== undefined);
    const guilty = withVerdict.filter(d => d.verdictSlant === 'Guilty').length;
    const innocent = withVerdict.filter(d => d.verdictSlant === 'Innocent').length;
    const neutral = withVerdict.filter(d => d.verdictSlant === 'Neutral').length;
    const total = guilty + innocent + neutral;
    let status: 'Guilty' | 'Not Guilty' | 'Mixed' | 'No verdicts' = 'No verdicts';
    if (total > 0) {
      if (guilty > innocent && guilty >= neutral) status = 'Guilty';
      else if (innocent > guilty && innocent >= neutral) status = 'Not Guilty';
      else status = 'Mixed';
    }
    return { guilty, innocent, neutral, total, status };
  }, [nonZeroDocs]);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const [fileColPx, setFileColPx] = useState(() => readLibraryColumnWidths().file);
  const [importanceColPx, setImportanceColPx] = useState(() => readLibraryColumnWidths().importance);
  const fileColPxRef = useRef(fileColPx);
  const importanceColPxRef = useRef(importanceColPx);
  fileColPxRef.current = fileColPx;
  importanceColPxRef.current = importanceColPx;

  const beginResize = useCallback(
    (which: 'file' | 'importance', clientX: number) => {
      const startX = clientX;
      const startW = which === 'file' ? fileColPxRef.current : importanceColPxRef.current;
      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        if (which === 'file') {
          const w = Math.min(FILE_COL_MAX, Math.max(FILE_COL_MIN, startW + dx));
          fileColPxRef.current = w;
          setFileColPx(w);
        } else {
          const w = Math.min(IMPORTANCE_COL_MAX, Math.max(IMPORTANCE_COL_MIN, startW + dx));
          importanceColPxRef.current = w;
          setImportanceColPx(w);
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        persistLibraryColumnWidths(fileColPxRef.current, importanceColPxRef.current);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    []
  );

  // Restore scroll when Library remounts (e.g. switching tabs) without parent state on every scroll.
  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (el && libraryScrollTopRef) {
      el.scrollTop = libraryScrollTopRef.current;
    }
  }, [libraryScrollTopRef]);

  return (
    <div className={`flex flex-col flex-1 h-full w-full min-h-0 min-w-0 overflow-hidden ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      
      {/* Search and Actions Bar */}
      <div className={`px-4 py-3 flex flex-wrap md:flex-nowrap items-center gap-3 border-b flex-shrink-0 z-30 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
        <div className={`flex-shrink-0 px-3 py-1.5 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'}`}>
           <div className="p-1.5 bg-indigo-500/10 rounded-lg text-indigo-500"><Database size={14} /></div>
           <div className="flex flex-col" title="Total documents in vault (all imports, including previous sessions)">
              <span className="text-[7px] font-black uppercase text-slate-500 tracking-widest">Global Registry</span>
              <span className="text-xs font-black tracking-tight">{stats.total.toLocaleString()} Units</span>
           </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
           <button onClick={onUpload} className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 text-white rounded-lg font-black text-[9px] uppercase tracking-widest shadow-md hover:bg-indigo-500 transition-all active:scale-95">
             <UploadCloud size={14} /> <span>File</span>
           </button>
           <button onClick={onFolderUpload} className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 text-white dark:bg-slate-700 rounded-lg font-black text-[9px] uppercase tracking-widest shadow-md hover:bg-slate-700 transition-all active:scale-95">
             <FolderPlus size={14} /> <span>Folder</span>
           </button>
           {documents.length > 0 && (
             <button onClick={onExport} className="flex items-center gap-1.5 px-3 py-2 bg-amber-600 text-white rounded-lg font-black text-[9px] uppercase tracking-widest shadow-md hover:bg-amber-500 transition-all active:scale-95" title="Download a backup file so you can restore on any URL or device">
               <Download size={14} /> <span>Export backup</span>
             </button>
           )}
           <button onClick={onImport} className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-lg font-black text-[9px] uppercase tracking-widest shadow-md hover:bg-emerald-500 transition-all active:scale-95" title="Restore from a previously exported backup (JSON)">
             <Upload size={14} /> <span>Restore</span>
           </button>
           {stats.pending > 0 && (
              <button onClick={onBatchProcess} className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-lg font-black text-[9px] uppercase tracking-widest shadow-lg animate-pulse hover:bg-emerald-500 transition-all">
                <Zap size={14} /> <span>Sync All</span>
              </button>
           )}
        </div>

        {/* Verdict status from Analysis tab Forensic Verdict Matrix */}
        <div className={`flex-shrink-0 flex items-center gap-3 px-4 py-2 rounded-xl border min-w-[200px] ${isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
          <div className="flex items-center gap-2">
            <Scale size={16} className={verdictStats.status === 'Guilty' ? 'text-rose-500' : verdictStats.status === 'Not Guilty' ? 'text-emerald-500' : verdictStats.status === 'Mixed' ? 'text-amber-500' : 'text-slate-400'} />
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Verdict</span>
            <span className={`text-xs font-black uppercase ${
              verdictStats.status === 'Guilty' ? 'text-rose-600' :
              verdictStats.status === 'Not Guilty' ? 'text-emerald-600' :
              verdictStats.status === 'Mixed' ? 'text-amber-600' : 'text-slate-400'
            }`}>
              {verdictStats.status === 'No verdicts' ? '—' : verdictStats.status}
            </span>
          </div>
          <div className="flex-1 h-2 rounded-full overflow-hidden flex min-w-[80px] bg-slate-700">
            {verdictStats.total > 0 ? (
              <>
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${(verdictStats.innocent / verdictStats.total) * 100}%`, minWidth: verdictStats.innocent > 0 ? 4 : 0 }}
                  title={`Innocent: ${verdictStats.innocent}`}
                />
                <div
                  className="h-full bg-slate-500 transition-all duration-300"
                  style={{ width: `${(verdictStats.neutral / verdictStats.total) * 100}%`, minWidth: verdictStats.neutral > 0 ? 4 : 0 }}
                  title={`Neutral: ${verdictStats.neutral}`}
                />
                <div
                  className="h-full bg-rose-500 transition-all duration-300"
                  style={{ width: `${(verdictStats.guilty / verdictStats.total) * 100}%`, minWidth: verdictStats.guilty > 0 ? 4 : 0 }}
                  title={`Guilty: ${verdictStats.guilty}`}
                />
              </>
            ) : null}
          </div>
          {verdictStats.total > 0 && (
            <span className="text-[9px] font-bold text-slate-500 tabular-nums">
              {verdictStats.innocent} / {verdictStats.neutral} / {verdictStats.guilty}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-[200px] relative">
           <input 
             value={search} onChange={e => setSearch(e.target.value)}
             className={`w-full p-2.5 pl-10 rounded-xl text-[11px] outline-none font-bold border transition-all ${isDarkMode ? 'bg-slate-900 border-slate-800 focus:border-indigo-500' : 'bg-white border-slate-200 focus:border-indigo-500 shadow-inner'}`}
             placeholder="Search name / class — or #42 for vault number…"
           />
           <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
      </div>

      <section className="flex-1 flex flex-col min-h-0 min-w-0 p-3 md:p-4 overflow-hidden">
        <div className={`flex-1 flex flex-col min-h-0 min-w-0 rounded-[2rem] border overflow-hidden shadow-xl ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div
            ref={scrollContainerRef}
            className="flex-1 min-w-0 overflow-x-auto overflow-y-auto scrollbar-hide"
            onScroll={(e) => {
              if (libraryScrollTopRef) {
                libraryScrollTopRef.current = (e.target as HTMLDivElement).scrollTop;
              }
            }}
          >
            <table className="w-full min-w-[52rem] table-fixed border-collapse">
              <colgroup>
                <col style={{ width: fileColPx }} />
                <col />
                <col />
                <col />
                <col />
                <col />
                <col />
                <col />
                <col />
                <col style={{ width: importanceColPx }} />
                <col />
              </colgroup>
              <thead className="sticky top-0 z-30">
                <tr className={`text-[7px] font-black uppercase tracking-wider border-b ${isDarkMode ? 'bg-slate-900/95 text-slate-500' : 'bg-white/95 text-slate-400'} backdrop-blur-md`}>
                  <th
                    className="relative px-2 sm:px-3 py-3 pr-4 text-left align-bottom box-border"
                    style={{ width: fileColPx, maxWidth: fileColPx, minWidth: fileColPx }}
                  >
                    <span className="pointer-events-none">File</span>
                    <ColumnResizeHandle
                      isDarkMode={isDarkMode}
                      onPointerDown={(e) => beginResize('file', e.clientX)}
                      onDoubleClick={() => {
                        setFileColPx(DEFAULT_FILE_COL_PX);
                        fileColPxRef.current = DEFAULT_FILE_COL_PX;
                        persistLibraryColumnWidths(DEFAULT_FILE_COL_PX, importanceColPxRef.current);
                      }}
                    />
                  </th>
                  <th className="px-2 py-3 text-center align-bottom whitespace-nowrap">Process</th>
                  <th className="px-2 py-3 text-center align-bottom hidden md:table-cell whitespace-nowrap">Signals</th>
                  <th className="px-2 py-3 text-center align-bottom hidden md:table-cell whitespace-nowrap">Registry</th>
                  <th className="px-1.5 py-3 text-center align-bottom hidden md:table-cell max-w-[4rem] leading-tight" title="Human checked document">
                    <span className="block tracking-normal">Human</span>
                    <span className="block opacity-70 font-bold normal-case text-[6px]">check</span>
                  </th>
                  <th className="px-1.5 py-3 text-center align-bottom hidden md:table-cell max-w-[4rem] leading-tight" title="Analysis verified">
                    <span className="block tracking-normal">Analysis</span>
                    <span className="block opacity-70 font-bold normal-case text-[6px]">verified</span>
                  </th>
                  <th className="px-1.5 py-3 text-center align-bottom hidden md:table-cell whitespace-nowrap" title="Reader intel (info bits)">
                    Intel
                  </th>
                  <th className="px-1.5 py-3 text-center align-bottom hidden md:table-cell whitespace-nowrap" title="Reader timeline / events">
                    Events
                  </th>
                  <th className="px-1.5 py-3 text-center align-bottom hidden md:table-cell whitespace-nowrap">KG</th>
                  <th
                    className="relative px-2 py-3 pr-4 text-left align-bottom min-w-0 box-border"
                    style={{ width: importanceColPx, maxWidth: importanceColPx, minWidth: importanceColPx }}
                  >
                    <span className="pointer-events-none">Importance</span>
                    <ColumnResizeHandle
                      isDarkMode={isDarkMode}
                      onPointerDown={(e) => beginResize('importance', e.clientX)}
                      onDoubleClick={() => {
                        setImportanceColPx(DEFAULT_IMPORTANCE_COL_PX);
                        importanceColPxRef.current = DEFAULT_IMPORTANCE_COL_PX;
                        persistLibraryColumnWidths(fileColPxRef.current, DEFAULT_IMPORTANCE_COL_PX);
                      }}
                    />
                  </th>
                  <th className="px-3 sm:px-4 py-3 text-right align-bottom whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDocs.map(doc => (
                  <LibraryRow 
                    key={doc.id} 
                    doc={doc}
                    vaultNumber={vaultNumberByDocId.get(doc.id) ?? 0}
                    onSelect={onSelect} 
                    onFullPipeline={onFullPipeline}
                    onUpdateDoc={onUpdateDoc}
                    nlpRunningDocId={nlpRunningDocId}
                    runAiRunningDocId={runAiRunningDocId}
                    runAiProgress={runAiProgress}
                    isDarkMode={isDarkMode}
                    fileColumnWidthPx={fileColPx}
                  />
                ))}
              </tbody>
            </table>
            
            {filteredDocs.length === 0 && (
              <div className="py-12 px-4 flex flex-col items-center justify-center text-center max-w-xl mx-auto">
                 <div className="p-6 bg-slate-500/5 rounded-full mb-4">
                    <Database size={32} className="text-slate-500/30" />
                 </div>
                 <p className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-500">Forensic Registry Empty</p>
                 <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mt-1">Map folder or register file to begin</p>
                 {/* Clarify: app already auto-loads; empty = different URL or first time */}
                 <div className={`mt-8 w-full p-5 rounded-2xl border text-left ${isDarkMode ? 'bg-indigo-950/30 border-indigo-500/40' : 'bg-indigo-50 border-indigo-200'}`}>
                    <p className="text-[10px] font-black uppercase text-indigo-700 dark:text-indigo-400 mb-2">The app loads your data automatically</p>
                    <p className="text-[9px] font-medium text-slate-600 dark:text-slate-400 mb-2">
                       On every launch we load the vault from this address. This screen is empty because you’re on a new URL (e.g. different port) or it’s your first visit here.
                    </p>
                    <p className="text-[9px] font-medium text-slate-600 dark:text-slate-400 mb-3">
                       To have your data here every time, always open the same link. Bookmark it:
                    </p>
                    <p className="text-[8px] text-slate-500 dark:text-slate-500 mb-3 font-mono break-all bg-black/5 dark:bg-white/5 px-2 py-1.5 rounded">
                       {typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}
                    </p>
                    <p className="text-[8px] text-slate-500 dark:text-slate-500 mb-3">
                       If your documents were on another tab or URL, export a backup there (Export backup above or Settings → Create Recovery Node), then use Restore below to load that file here.
                    </p>
                    <button onClick={onImport} className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2">
                       <Upload size={16} /> Restore from backup file
                    </button>
                 </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default React.memo(LibraryView);

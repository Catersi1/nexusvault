
import React, { useState, useMemo, useRef, useLayoutEffect } from 'react';
import { 
  Search, FileText, Loader2, ChevronRight, 
  UploadCloud, FolderPlus, Sparkles, Cpu, 
  Activity, Hash, Info, Zap, Database, ShieldCheck, Scale, ScanLine, CheckCircle2, Download, Upload
} from 'lucide-react';
import { DocumentData, DocumentRelevanceTag } from '../types';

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
  /** Persisted scroll position from parent (in pixels). */
  scrollTop?: number;
  /** Report scroll changes back to parent. */
  onScrollChange?: (top: number) => void;
}

const RELEVANCE_OPTIONS: { value: '' | DocumentRelevanceTag; label: string }[] = [
  { value: '', label: '—' },
  { value: 'related', label: 'Related' },
  { value: 'somewhat_related', label: 'Somewhat related' },
  { value: 'unrelated_but_relevant', label: 'Unrelated but relevant' },
];

// Optimization: Memoized individual row component to prevent full table re-renders
const LibraryRow = React.memo(({
doc, onSelect, onFullPipeline, onUpdateDoc, nlpRunningDocId, runAiRunningDocId, runAiProgress, isDarkMode
}: {
  doc: DocumentData,
  onSelect: (doc: DocumentData) => void,
  onFullPipeline?: (doc: DocumentData) => void,
  onUpdateDoc?: (doc: DocumentData) => void,
  nlpRunningDocId?: string | null,
  runAiRunningDocId?: string | null,
  runAiProgress?: number,
  isDarkMode: boolean
}) => {
  const runPipeline = (e: React.MouseEvent) => {
    e.stopPropagation();
    onFullPipeline?.(doc);
  };
  const handleRelevanceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    e.stopPropagation();
    const value = e.target.value as '' | DocumentRelevanceTag;
    onUpdateDoc?.({ ...doc, relevanceTag: value || undefined });
  };
  return (
    <tr className={`group transition-all ${isDarkMode ? 'hover:bg-slate-800/40' : 'hover:bg-indigo-50/20'}`}>
      <td className="px-5 py-4 cursor-pointer" onClick={() => doc.status === 'complete' && onSelect(doc)}>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-500/10 text-indigo-500 rounded-lg flex-shrink-0 group-hover:scale-110 group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-sm">
             <FileText size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-black truncate leading-tight tracking-tight">{getFileName(doc.title)}</p>
            <div className="flex flex-wrap items-center gap-2 mt-1 opacity-70">
               <span className="text-[7px] font-black uppercase tracking-widest bg-slate-500/5 px-1.5 py-0.5 rounded border border-slate-500/10">{doc.size}</span>
               <span className="text-[7px] text-slate-300 hidden md:inline">•</span>
               <span className={`text-[7px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded border ${
                 doc.docCategory === 'Unclassified' ? 'text-slate-500 bg-slate-500/5 border-slate-500/10' : 'text-indigo-500 bg-indigo-500/5 border-indigo-500/10'
               }`}>
                  {doc.docCategory || 'Unclassified'}
               </span>
            </div>
          </div>
        </div>
      </td>

      <td className="px-3 py-4 text-center">
         {runAiRunningDocId === doc.id ? (
           <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-violet-500/10 text-violet-500 rounded-lg border border-violet-500/20">
             <Loader2 size={12} className="animate-spin flex-shrink-0" />
             <span className="text-[8px] font-black uppercase tracking-widest">AI {runAiProgress ?? 0}%</span>
           </div>
         ) : nlpRunningDocId === doc.id ? (
           <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-indigo-500/10 text-indigo-500 rounded-lg border border-indigo-500/20">
             <Loader2 size={12} className="animate-spin flex-shrink-0" />
             <span className="text-[8px] font-black uppercase tracking-widest">NLP…</span>
           </div>
         ) : doc.status === 'processing' ? (
           <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-lg border border-amber-500/20">
             <Loader2 size={12} className="animate-spin flex-shrink-0" />
             <span className="text-[8px] font-black uppercase tracking-widest">OCR {doc.ocrProgress ?? 0}%</span>
           </div>
         ) : onFullPipeline ? (
           doc.hasAiAnalysis ? (
             <button
               onClick={runPipeline}
               className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-600 hover:bg-slate-500 dark:bg-slate-500 dark:hover:bg-slate-400 text-white rounded-lg text-[8px] font-black uppercase tracking-widest shadow transition-all border border-slate-500/50"
               title="Reprocess this document (NLP → AI)"
             >
               <Zap size={12} /> Redo
             </button>
           ) : (
             <button
               onClick={runPipeline}
               className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-amber-600 via-indigo-600 to-violet-600 hover:from-amber-500 hover:via-indigo-500 hover:to-violet-500 text-white rounded-lg text-[8px] font-black uppercase tracking-widest shadow-md transition-all"
               title="Run OCR → NLP → AI in one go"
             >
               <Zap size={12} /> Process
             </button>
           )
         ) : (
           <span className="text-[7px] text-slate-500 font-bold uppercase tracking-widest opacity-40">—</span>
         )}
      </td>

      <td className="px-3 py-4 text-center hidden md:table-cell">
         {doc.hotWords.length > 0 ? (
           <div className="flex items-center justify-center gap-1 text-amber-500">
             <Hash size={10} />
             <span className="text-[9px] font-black">{doc.hotWords.length}</span>
           </div>
         ) : (
           <span className="text-[7px] text-slate-400 font-bold opacity-30">NONE</span>
         )}
      </td>

      <td className="px-3 py-4 text-center hidden md:table-cell">
         <div className="flex flex-col items-center gap-0.5">
            <div className={`w-1.5 h-1.5 rounded-full ${doc.status === 'complete' ? 'bg-emerald-500' : 'bg-amber-500'} ${doc.status === 'processing' ? 'animate-pulse' : ''}`}></div>
            <span className="text-[7px] font-black text-slate-500 uppercase tracking-widest">{doc.status}</span>
         </div>
      </td>

      {/* KG column: mark this document for Knowledge Graph extraction */}
      <td className="px-3 py-4 text-center hidden md:table-cell" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onUpdateDoc?.({ ...doc, includeInKg: !doc.includeInKg })}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[8px] font-black uppercase tracking-widest border ${
            doc.includeInKg
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
              : 'bg-slate-800/40 border-slate-700 text-slate-400'
          }`}
          title="Toggle inclusion of this document in Knowledge Graph extraction"
        >
          <ScanLine size={10} />
          {doc.includeInKg ? 'KG ON' : 'KG OFF'}
        </button>
      </td>

      <td className="px-3 py-4" onClick={e => e.stopPropagation()}>
         <select
           value={doc.relevanceTag ?? ''}
           onChange={handleRelevanceChange}
           title="Document importance / relevance"
           className={`w-full max-w-[11rem] px-2 py-1.5 rounded-lg text-[9px] font-bold border outline-none cursor-pointer ${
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

      <td className="px-5 py-4 text-right">
         <div className="flex items-center justify-end gap-3">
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
  documents, onSelect, onUpload, onFolderUpload, onRestore, onExport, onImport, onInitialize, onDeepScan, onNeuralLink, onRunAiScan, onFullPipeline, onBatchProcess, onUpdateDoc, uploading, nlpRunningDocId, runAiRunningDocId, runAiProgress, isDarkMode, scrollTop = 0, onScrollChange 
}) => {
  const [search, setSearch] = useState('');

  const nonZeroDocs = useMemo(() => documents.filter(doc => parseFloat(doc.size) > 0), [documents]);

  const filteredDocs = useMemo(() => {
    if (!search.trim()) return nonZeroDocs;
    const s = search.toLowerCase();
    return nonZeroDocs.filter(doc => 
      doc.title.toLowerCase().includes(s) ||
      (doc.docCategory && doc.docCategory.toLowerCase().includes(s))
    );
  }, [nonZeroDocs, search]);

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
  // Restore scroll position from parent when Library mounts or scrollTop changes.
  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = scrollTop;
    }
  }, [scrollTop]);

  return (
    <div className={`flex flex-col flex-1 h-full w-full min-h-0 overflow-hidden ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      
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
             placeholder="Search by file name or classification..."
           />
           <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
      </div>

      <section className="flex-1 flex flex-col min-h-0 p-3 md:p-4 overflow-hidden">
        <div className={`flex-1 flex flex-col min-h-0 rounded-[2rem] border overflow-hidden shadow-xl ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-x-auto overflow-y-auto scrollbar-hide"
            onScroll={(e) => {
              const top = (e.target as HTMLDivElement).scrollTop;
              onScrollChange?.(top);
            }}
          >
            <table className="w-full text-left border-collapse table-fixed">
              <thead className="sticky top-0 z-30">
                <tr className={`text-[8px] font-black uppercase tracking-[0.2em] border-b ${isDarkMode ? 'bg-slate-900/95 text-slate-500' : 'bg-white/95 text-slate-400'} backdrop-blur-md`}>
                  <th className="px-5 py-4 w-[32%] md:w-[34%]">File</th>
                  <th className="px-3 py-4 w-[16%] text-center">Process</th>
                  <th className="px-3 py-4 w-[8%] text-center hidden md:table-cell">Signals</th>
                  <th className="px-3 py-4 w-[8%] text-center hidden md:table-cell">Registry</th>
                  <th className="px-3 py-4 w-[8%] text-center hidden md:table-cell">KG</th>
                  <th className="px-3 py-4 w-[14%]">Importance</th>
                  <th className="px-5 py-4 w-[12%] text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDocs.map(doc => (
                  <LibraryRow 
                    key={doc.id} 
                    doc={doc} 
                    onSelect={onSelect} 
                    onFullPipeline={onFullPipeline}
                    onUpdateDoc={onUpdateDoc}
                    nlpRunningDocId={nlpRunningDocId}
                    runAiRunningDocId={runAiRunningDocId}
                    runAiProgress={runAiProgress}
                    isDarkMode={isDarkMode} 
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

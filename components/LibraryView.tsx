
import React, { useState, useMemo } from 'react';
import { 
  Search, FileText, Loader2, ChevronRight, 
  UploadCloud, FolderPlus, Sparkles, Cpu, 
  Activity, Hash, Info, Zap, Database, ShieldCheck, Scale, ScanLine, CheckCircle2
} from 'lucide-react';
import { DocumentData } from '../types';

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
  onBatchProcess: () => void;
  uploading: boolean;
  nlpRunningDocId?: string | null;
  runAiRunningDocId?: string | null;
  runAiProgress?: number;
  statusMessage?: string;
  isDarkMode: boolean;
  vaultDetected: boolean;
  suppressedCount: number;
}

// Optimization: Memoized individual row component to prevent full table re-renders
const LibraryRow = React.memo(({ 
doc, onSelect, onInitialize, onDeepScan, onNeuralLink, onRunAiScan, nlpRunningDocId, runAiRunningDocId, runAiProgress, isDarkMode
}: {
  doc: DocumentData, 
  onSelect: (doc: DocumentData) => void, 
  onInitialize: (id: string) => void,
  onDeepScan: (doc: DocumentData) => void,
  onNeuralLink?: (doc: DocumentData) => void,
  onRunAiScan?: (doc: DocumentData) => void,
  nlpRunningDocId?: string | null,
  runAiRunningDocId?: string | null,
  runAiProgress?: number,
  isDarkMode: boolean 
}) => {
  const triggerNeuralLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    (onNeuralLink ?? onDeepScan)(doc);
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
         {doc.status === 'pending' ? (
           <button onClick={(e) => { e.stopPropagation(); onInitialize(doc.id); }} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-[8px] font-black uppercase tracking-widest shadow transition-all" title="Run OCR to extract text">
             <ScanLine size={12} /> OCR
           </button>
         ) : doc.status === 'processing' ? (
           <div className="inline-flex items-center gap-1.5 px-2 py-1 text-indigo-500">
             <Loader2 size={12} className="animate-spin" />
             <span className="text-[8px] font-black">{doc.ocrProgress ?? 0}%</span>
           </div>
         ) : doc.status === 'error' && !doc.textContent?.trim() ? (
           <span className="inline-flex items-center gap-1 text-rose-500 text-[8px] font-black uppercase" title="OCR failed">
             Error
           </span>
         ) : (
           <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-[8px] font-black uppercase" title="OCR complete">
             <CheckCircle2 size={12} /> Done
           </span>
         )}
      </td>
      
      <td className="px-3 py-4 text-center">
         {nlpRunningDocId === doc.id ? (
           <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-indigo-500/10 text-indigo-500 rounded-lg border border-indigo-500/20">
             <Loader2 size={12} className="animate-spin flex-shrink-0" />
             <span className="text-[8px] font-black uppercase tracking-widest">Running NLP…</span>
           </div>
         ) : doc.hasAiAnalysis ? (
           <div className="flex flex-col items-center gap-1.5">
             <div className="inline-flex items-center gap-1.5 px-2 py-1 bg-emerald-500/10 text-emerald-500 rounded-lg border border-emerald-500/20 shadow-sm">
               <ShieldCheck size={10} />
               <span className="font-black text-[7px] uppercase tracking-widest">Verified</span>
             </div>
             <button 
               onClick={(e) => { e.stopPropagation(); onDeepScan(doc); }} 
               className="text-[7px] font-black uppercase tracking-widest text-indigo-400 hover:text-indigo-300 transition-colors"
               title="Run local NLP again on this document"
             >
               Redo NLP
             </button>
           </div>
         ) : doc.status === 'complete' ? (
           <button 
             onClick={triggerNeuralLink} 
             className="text-[8px] font-black uppercase tracking-widest bg-indigo-600 text-white px-3 py-1.5 rounded-lg shadow-md hover:bg-indigo-500 transition-all cursor-pointer"
             title="Run local NLP (entities, dates, keywords) — no API"
           >
             NLP
           </button>
         ) : (
           <button 
             onClick={triggerNeuralLink} 
             className="text-[8px] font-black uppercase tracking-widest bg-amber-600 text-white px-3 py-1.5 rounded-lg shadow-md hover:bg-amber-500 transition-all cursor-pointer"
             title="Run OCR then local NLP (no API)"
           >
             NLP
           </button>
         )}
      </td>

      <td className="px-3 py-4 text-center">
         {runAiRunningDocId === doc.id ? (
           <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-violet-500/10 text-violet-500 rounded-lg border border-violet-500/20">
             <Loader2 size={12} className="animate-spin flex-shrink-0" />
             <span className="text-[8px] font-black uppercase tracking-widest">Run AI {runAiProgress ?? 0}%</span>
           </div>
         ) : doc.status === 'complete' && onRunAiScan ? (
           <button 
             onClick={(e) => { e.stopPropagation(); onRunAiScan(doc); }} 
             className="text-[8px] font-black uppercase tracking-widest bg-violet-600 text-white px-2.5 py-1.5 rounded-lg shadow-md hover:bg-violet-500 transition-all cursor-pointer"
             title="Run AI analysis (optional, uses API)"
           >
             Run AI
           </button>
         ) : doc.hasAiAnalysis ? (
           <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-[8px] font-black uppercase" title="AI analysis complete">
             <CheckCircle2 size={12} /> Done
           </span>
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

      <td className="px-5 py-4 text-right">
         <div className="flex items-center justify-end gap-3">
          {doc.status === 'pending' ? (
            <button onClick={(e) => { e.stopPropagation(); onInitialize(doc.id); }} className="px-4 py-1.5 bg-slate-900 text-white dark:bg-white dark:text-slate-900 rounded-lg text-[9px] font-black uppercase tracking-widest shadow hover:scale-105 active:scale-95 transition-all">
              Init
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
  documents, onSelect, onUpload, onFolderUpload, onInitialize, onDeepScan, onNeuralLink, onRunAiScan, onBatchProcess, uploading, nlpRunningDocId, runAiRunningDocId, runAiProgress, isDarkMode 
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
          <div className="flex-1 overflow-x-auto overflow-y-auto scrollbar-hide">
            <table className="w-full text-left border-collapse table-fixed">
              <thead className="sticky top-0 z-30">
                <tr className={`text-[8px] font-black uppercase tracking-[0.2em] border-b ${isDarkMode ? 'bg-slate-900/95 text-slate-500' : 'bg-white/95 text-slate-400'} backdrop-blur-md`}>
                  <th className="px-5 py-4 w-[40%] md:w-[45%]">File</th>
                  <th className="px-3 py-4 w-[10%] text-center">OCR</th>
                  <th className="px-3 py-4 w-[12%] text-center">NLP</th>
                  <th className="px-3 py-4 w-[10%] text-center">AI</th>
                  <th className="px-3 py-4 w-[10%] text-center hidden md:table-cell">Signals</th>
                  <th className="px-3 py-4 w-[10%] text-center hidden md:table-cell">Registry</th>
                  <th className="px-5 py-4 w-[13%] text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDocs.map(doc => (
                  <LibraryRow 
                    key={doc.id} 
                    doc={doc} 
                    onSelect={onSelect} 
                    onInitialize={onInitialize} 
                    onDeepScan={onDeepScan} 
                    onNeuralLink={onNeuralLink}
                    onRunAiScan={onRunAiScan}
                    nlpRunningDocId={nlpRunningDocId}
                    runAiRunningDocId={runAiRunningDocId}
                    runAiProgress={runAiProgress}
                    isDarkMode={isDarkMode} 
                  />
                ))}
              </tbody>
            </table>
            
            {filteredDocs.length === 0 && (
              <div className="py-24 flex flex-col items-center justify-center text-center">
                 <div className="p-6 bg-slate-500/5 rounded-full mb-4">
                    <Database size={32} className="text-slate-500/30" />
                 </div>
                 <p className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-500">Forensic Registry Empty</p>
                 <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mt-1">Map folder or register file to begin</p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default React.memo(LibraryView);

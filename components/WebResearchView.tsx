
import React, { useState, useMemo } from 'react';
import { 
  Search, Globe, ShieldCheck, Link2, Download, Trash2, 
  RefreshCw, Bookmark, Plus, ExternalLink, Activity, 
  Zap, Info, ListChecks, FileText, CheckCircle2, Loader2 
} from 'lucide-react';
import { GeminiService } from '../services/geminiService';
import { ResearchSignal } from '../types';

interface Props {
  isDarkMode: boolean;
}

const WebResearchView: React.FC<Props> = ({ isDarkMode }) => {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [vaultClipboard, setVaultClipboard] = useState<ResearchSignal[]>([]);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const items = await GeminiService.searchWeb(query);
      setResults(items.map((item, i) => ({
        id: `res-${Date.now()}-${i}`,
        title: item.title,
        url: item.url,
        snippet: item.snippet,
        source: item.source
      })));
      if (items.length === 0) setSearchError('No results found. Try a different query or check your connection.');
    } catch (err) {
      console.error(err);
      setSearchError('Search failed. Try again or use a different query.');
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const openScribdInBrowser = () => {
    const url = GeminiService.getScribdSearchUrl(query);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const clipSignal = (res: any) => {
    if (vaultClipboard.find(c => c.url === res.url)) return;
    const signal: ResearchSignal = {
      id: `clip-${Date.now()}`,
      title: res.title,
      url: res.url,
      snippet: res.snippet,
      source: res.source,
      timestamp: new Date().toISOString()
    };
    setVaultClipboard(prev => [signal, ...prev]);
  };

  const generateForensicPdf = async () => {
    if (vaultClipboard.length === 0) return;
    setIsGeneratingPdf(true);
    try {
      const content = `Report Session: ${new Date().toLocaleString()}\n\nSignals:\n${vaultClipboard.map(s => `[${s.source}] ${s.title}\n${s.url}`).join('\n\n')}`;
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nexus-intel-${Date.now()}.txt`;
      link.click();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className={`h-full flex flex-col md:flex-row overflow-hidden transition-colors ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#f8fafc] text-slate-900'}`}>
      
      <main className="flex-1 flex flex-col overflow-hidden">
        <header className="p-6 md:p-8 border-b dark:border-slate-800 space-y-6">
           <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                 <div className="p-3 bg-indigo-600 rounded-2xl text-white shadow-lg"><Globe size={24} /></div>
                 <div>
                    <h2 className="text-2xl font-black tracking-tight">Intelligence Terminal</h2>
                    <p className="text-[8px] font-black text-slate-500 uppercase tracking-widest mt-1">Global Surface Mapping Link</p>
                 </div>
              </div>
              <button 
                onClick={generateForensicPdf}
                disabled={isGeneratingPdf || vaultClipboard.length === 0}
                className="flex items-center gap-2 px-6 py-3 bg-slate-900 text-white dark:bg-indigo-600 rounded-2xl text-[9px] font-black uppercase tracking-widest shadow-xl disabled:opacity-50"
              >
                {isGeneratingPdf ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
                Export Intel Report
              </button>
           </div>

           <form onSubmit={handleSearch} className="relative">
              <input 
                value={query} onChange={e => setQuery(e.target.value)}
                placeholder="Synthesize forensic search vectors..."
                className={`w-full p-5 pl-14 rounded-2xl border-2 text-sm font-bold outline-none transition-all ${
                  isDarkMode ? 'bg-slate-900 border-slate-800 focus:border-indigo-500' : 'bg-white border-slate-100 shadow-inner focus:border-indigo-500'
                }`}
              />
              <Search size={18} className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-400" />
              <button type="submit" disabled={isSearching} className="absolute right-3 top-1/2 -translate-y-1/2 px-6 py-2 bg-indigo-600 text-white rounded-xl text-[9px] font-black uppercase tracking-widest shadow-lg">
                {isSearching ? <RefreshCw size={14} className="animate-spin" /> : 'Search'}
              </button>
           </form>
           <button type="button" onClick={openScribdInBrowser} className="flex items-center gap-2 px-5 py-2.5 rounded-xl border-2 border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[9px] font-black uppercase tracking-widest hover:bg-amber-500/20 transition-colors">
             <ExternalLink size={14} /> Search on Scribd (opens in browser)
           </button>
           {searchError && <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">{searchError}</p>}
        </header>

        <section className="flex-1 overflow-y-auto p-6 md:p-8 scrollbar-hide pb-32">
           {isSearching ? (
             <div className="h-full flex flex-col items-center justify-center opacity-50"><Loader2 size={48} className="animate-spin text-indigo-500 mb-4" /><p className="text-[10px] font-black uppercase tracking-widest">Grounding Web Signals...</p></div>
           ) : searchError && results.length === 0 ? (
             <div className="h-full flex flex-col items-center justify-center opacity-80 text-center"><Info size={48} className="mb-4 text-amber-500" /><p className="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">{searchError}</p></div>
           ) : results.length > 0 ? (
             <div className="max-w-4xl mx-auto space-y-6">
                {results.map(res => (
                  <div key={res.id} className={`p-6 rounded-3xl border transition-all ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100 shadow-xl'}`}>
                     <div className="flex items-center justify-between mb-3">
                        <span className="px-2 py-0.5 rounded text-[7px] font-black uppercase bg-indigo-500 text-white">{res.source}</span>
                        <div className="flex gap-2">
                           <button onClick={() => clipSignal(res)} className="p-2 bg-indigo-600/10 text-indigo-500 rounded-lg hover:bg-indigo-600 hover:text-white transition-all"><Bookmark size={12} /></button>
                           <a href={res.url} target="_blank" className="p-2 bg-slate-100 dark:bg-slate-800 rounded-lg"><ExternalLink size={12} /></a>
                        </div>
                     </div>
                     <h4 className="text-lg font-black tracking-tight mb-2">{res.title}</h4>
                     <p className="text-xs text-slate-500 leading-relaxed italic">"{res.snippet}"</p>
                  </div>
                ))}
             </div>
           ) : (
             <div className="h-full flex flex-col items-center justify-center opacity-20 text-center"><Search size={48} className="mb-4" /><p className="text-[10px] font-black uppercase tracking-widest">Initiate search vector for web grounding</p></div>
           )}
        </section>
      </main>

      <aside className={`w-full md:w-96 border-l flex flex-col flex-shrink-0 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-2xl'}`}>
         <div className="p-8 border-b dark:border-slate-800"><h3 className="text-[10px] font-black uppercase tracking-widest text-indigo-500 flex items-center gap-2"><ShieldCheck size={16} /> Signal Clipboard</h3></div>
         <div className="flex-1 overflow-y-auto p-6 space-y-4 scrollbar-hide pb-32">
            {vaultClipboard.map(signal => (
              <div key={signal.id} className={`p-4 rounded-2xl border relative ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-100'}`}>
                 <button onClick={() => setVaultClipboard(prev => prev.filter(s => s.id !== signal.id))} className="absolute top-4 right-4 text-slate-400 hover:text-rose-500"><Trash2 size={12} /></button>
                 <p className="text-[10px] font-black truncate pr-6">{signal.title}</p>
                 <p className="text-[9px] text-slate-500 mt-2 line-clamp-2">"{signal.snippet}"</p>
              </div>
            ))}
            {vaultClipboard.length === 0 && <div className="py-20 text-center opacity-20"><Bookmark size={32} className="mx-auto mb-4" /><p className="text-[8px] font-black uppercase">Clip intel for report</p></div>}
         </div>
      </aside>
    </div>
  );
};

export default WebResearchView;

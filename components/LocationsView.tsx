
import React, { useState, useMemo } from 'react';
import { Globe, MapPin, Search, Loader2, Database, Target, Activity, List, LayoutGrid, ExternalLink } from 'lucide-react';
import { DocumentData } from '../types';
import { GeminiService } from '../services/geminiService';

interface Props {
  documents: DocumentData[];
  isDarkMode: boolean;
}

const LocationsView: React.FC<Props> = ({ documents, isDarkMode }) => {
  const [subTab, setSubTab] = useState<'map' | 'chronicle'>('map');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [groundedResults, setGroundedResults] = useState<any[]>([]);

  const forensicLocations = useMemo(() => 
    documents.flatMap(doc => 
      (doc.locations ?? []).map(loc => ({ ...loc, docTitle: doc.title, isForensic: true }))
    ), [documents]
  );

  const locationsWithCoords = useMemo(() => 
    forensicLocations.filter(loc => (loc.lat !== 0 || loc.lng !== 0)), [forensicLocations]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const result = await GeminiService.searchLocationIntel(searchQuery);
      if (result.groundingChunks) {
        setGroundedResults(prev => [...result.groundingChunks, ...prev]);
      }
    } catch (err) { console.error(err); } finally { setIsSearching(false); }
  };

  return (
    <div className={`h-full w-full overflow-y-auto p-4 md:p-10 transition-colors ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#f8fafc] text-slate-900'}`}>
      <div className="max-w-7xl mx-auto w-full space-y-10 pb-20">
        <header className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
             <div className="p-4 bg-indigo-600 rounded-[2rem] shadow-2xl text-white"><Globe size={32} /></div>
             <div>
                <h2 className="text-3xl font-black tracking-tight">Geo-Spatial Intel</h2>
                <div className="flex items-center gap-2 mt-1">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Global Grounding Linked</p>
                </div>
             </div>
          </div>
          
          <div className={`flex p-1 rounded-2xl border ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
             <button onClick={() => setSubTab('map')} className={`flex items-center gap-2 px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${subTab === 'map' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-900'}`}>
                <LayoutGrid size={14} /> Map Grid
             </button>
             <button onClick={() => setSubTab('chronicle')} className={`flex items-center gap-2 px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${subTab === 'chronicle' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-900'}`}>
                <List size={14} /> Signal Chronicle
             </button>
          </div>
        </header>

        {subTab === 'map' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
             <div className={`lg:col-span-8 h-[500px] md:h-[600px] border rounded-[3rem] relative overflow-hidden ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-300 shadow-inner'}`}>
                <svg className="absolute inset-0 w-full h-full opacity-10" viewBox="0 0 1000 500" preserveAspectRatio="xMidYMid slice">
                  <path fill="currentColor" d="M150,150 L200,120 L250,150 L300,180 L350,150 L400,120 L450,150 L500,180 L550,150 L600,120 L650,150 L700,180 L750,150 L800,120 L850,150 L900,180" />
                  <rect width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="10 10" />
                  <g className="text-slate-400">
                    {Array.from({length: 20}).map((_, i) => <line key={i} x1={i*50} y1="0" x2={i*50} y2="500" stroke="currentColor" strokeWidth="0.1" />)}
                    {Array.from({length: 10}).map((_, i) => <line key={i} x1="0" y1={i*50} x2="1000" y2={i*50} stroke="currentColor" strokeWidth="0.1" />)}
                  </g>
                </svg>
                
                <div className="absolute inset-0 opacity-[0.05] bg-[radial-gradient(#000_2px,transparent_2px)] [background-size:40px_40px]"></div>
                
                {locationsWithCoords.map((loc, i) => {
                  const left = ((loc.lng + 180) / 360) * 100;
                  const top = ((90 - loc.lat) / 180) * 100;
                  return (
                    <div key={`${loc.name}-${i}`} className="absolute group z-10" style={{ left: `${left}%`, top: `${top}%` }}>
                       <div className="relative -translate-x-1/2 -translate-y-1/2">
                          <div className="w-4 h-4 bg-rose-500 rounded-full border-2 border-white shadow-[0_0_15px_rgba(244,63,94,0.6)] animate-pulse cursor-pointer"></div>
                          <div className={`absolute bottom-8 left-1/2 -translate-x-1/2 p-4 rounded-2xl border text-[11px] font-bold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-all pointer-events-none z-50 shadow-2xl ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
                             <p className="font-black uppercase tracking-tighter text-rose-500">{loc.name}</p>
                             <p className="text-[9px] text-slate-500 italic mt-1">Source: {loc.docTitle}</p>
                             <p className="text-[8px] font-mono text-indigo-400 mt-1">{loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}</p>
                          </div>
                       </div>
                    </div>
                  );
                })}

                <div className="absolute bottom-10 left-10 p-4 rounded-2xl bg-slate-950/80 text-white text-[10px] font-mono border border-slate-800 backdrop-blur-md z-20">
                   SIGNAL TRACKING OVERLAY • {locationsWithCoords.length} MAPPED • {forensicLocations.length} TOTAL
                </div>
             </div>
             
             <div className="lg:col-span-4 space-y-10">
                <form onSubmit={handleSearch} className="space-y-4">
                   <h3 className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-2"><Target size={14} /> Grounding Search</h3>
                   <div className="relative">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                      <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className={`w-full p-4 pl-12 rounded-2xl text-xs outline-none ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`} placeholder="Cross-reference global intel..." />
                   </div>
                   <button type="submit" disabled={isSearching} className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-900/20">
                      {isSearching ? <Loader2 size={16} className="animate-spin" /> : 'Ground Location'}
                   </button>
                </form>
                <div className={`p-8 border rounded-[3rem] ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
                   <h3 className="text-[10px] font-black uppercase text-slate-500 mb-6 flex items-center gap-2"><Database size={14} /> Signal Registry</h3>
                   <div className="space-y-4 max-h-[300px] overflow-y-auto pr-4 scrollbar-hide">
                      {forensicLocations.map((loc, i) => (
                        <div key={i} className="flex items-center gap-3 p-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                           <div className="p-2 bg-rose-500/10 rounded-lg"><MapPin size={12} className="text-rose-500" /></div>
                           <div className="min-w-0">
                             <p className="text-xs font-bold truncate">{loc.name}</p>
                             <p className="text-[8px] font-bold text-slate-400 uppercase">{loc.docTitle}</p>
                           </div>
                        </div>
                      ))}
                   </div>
                </div>
             </div>
          </div>
        ) : (
          <div className={`border rounded-[3rem] p-6 md:p-12 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 mb-10 flex items-center gap-3"><Activity size={20} className="text-indigo-500" /> Grounding Signal Chronicle</h3>
             <div className="space-y-6">
                {groundedResults.map((chunk, i) => (
                  <div key={`ground-${i}`} className={`p-6 border rounded-3xl flex flex-col md:flex-row items-center justify-between transition-all hover:translate-x-1 gap-4 ${isDarkMode ? 'bg-indigo-900/10 border-indigo-500/30' : 'bg-indigo-50 border-indigo-100 shadow-sm'}`}>
                    <div className="flex items-center gap-6">
                      <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl shadow-sm text-indigo-500"><Globe size={24} /></div>
                      <div>
                        <p className="text-lg font-black tracking-tight">{chunk.maps?.title || 'Grounded Intel'}</p>
                        <a href={chunk.maps?.uri} target="_blank" rel="noopener noreferrer" className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest mt-1 flex items-center gap-1">
                          <ExternalLink size={10} /> View on Google Maps
                        </a>
                      </div>
                    </div>
                  </div>
                ))}

                {forensicLocations.length > 0 ? forensicLocations.map((loc, i) => (
                  <div key={i} className={`p-6 border rounded-3xl flex flex-col md:flex-row items-center justify-between transition-all hover:translate-x-1 gap-4 ${isDarkMode ? 'bg-slate-800/50 border-slate-800 hover:border-indigo-500' : 'bg-slate-50 border-slate-100 hover:border-indigo-200 shadow-sm'}`}>
                     <div className="flex items-center gap-6">
                        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl shadow-sm text-rose-500"><MapPin size={24} /></div>
                        <div>
                           <p className="text-lg font-black tracking-tight">{loc.name}</p>
                           <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Source Unit: {loc.docTitle}</p>
                        </div>
                     </div>
                     <div className="text-right">
                        <p className="text-[11px] font-mono text-indigo-500 font-bold">{loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}</p>
                        <p className="text-[8px] font-black text-slate-500 uppercase tracking-widest mt-1">Verified Location Signal</p>
                     </div>
                  </div>
                )) : groundedResults.length === 0 && (
                  <div className="p-20 text-center opacity-20"><Database size={48} className="mx-auto mb-4" /><p className="font-black text-xs uppercase">No Grounding Signals Registered</p></div>
                )}
             </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LocationsView;

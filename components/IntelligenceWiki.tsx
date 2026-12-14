
import React, { useState, useMemo, useRef } from 'react';
import { Users, User, ShieldCheck, Sparkles, DollarSign, Database, FileText, ExternalLink, RefreshCw, Bookmark, Upload, Link2, Camera, Plus, Trash2, ShieldAlert, Heart, Zap, Crosshair, X, Search, Image } from 'lucide-react';
import { ForensicWiki, DocumentData, StanceType, ForensicRelationship, PoliticalLean } from '../types';
import type { SerializedGraphState } from '../services/GraphService';
import { TitleTagEditor } from './TitleTagEditor';
import { WikiProfileBrowser } from './WikiProfileBrowser';
import { Level2Review } from './Level2Review';
import { readTitleTags } from '../services/graphStore/titleTags';
import { GeminiService } from '../services/geminiService';
import { getLLMProvider, getOllamaModel, generateForensicWikiOllama } from '../services/ollamaService';
import { generateForensicWikiLmStudio } from '../services/lmStudioService';
import { dispatchByProvider, providerUsesRetrievedContext } from '../pipeline/dispatchLlm';
import { generateForensicWikiGrok } from '../services/GrokService';
import { generateForensicWikiKimi } from '../services/KimiService';
import { generateForensicWikiClaude } from '../services/ClaudeService';
import { loadRegistryHidden, saveRegistryHidden } from '../services/registryHidden';
import { retrieve } from '../services/RagService';

interface Props {
  wikis: ForensicWiki[];
  setWikis: React.Dispatch<React.SetStateAction<ForensicWiki[]>>;
  documents: DocumentData[];
  isDarkMode: boolean;
  ragEnabled?: boolean;
  maxRagChunks?: number;
  minimizeApiCalls?: boolean;
  graphSerialized?: SerializedGraphState | null;
  onGraphChange?: (graph: SerializedGraphState) => void;
  onOpenDocument?: (docId: string) => void;
}

const STANCE_COLORS: Record<StanceType, string> = {
  'Opposition': 'text-rose-500 bg-rose-500/10 border-rose-500/20',
  'Friend': 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20',
  'Pro': 'text-indigo-500 bg-indigo-500/10 border-indigo-500/20',
  'Neutral': 'text-slate-500 bg-slate-500/10 border-slate-500/20'
};

const IntelligenceWiki: React.FC<Props> = ({ wikis, setWikis, documents, isDarkMode, ragEnabled = false, maxRagChunks = 8, minimizeApiCalls = false, graphSerialized = null, onGraphChange, onOpenDocument }) => {
  const [isGenerating, setIsGenerating] = useState<string | null>(null);
  const [isSearchingImages, setIsSearchingImages] = useState(false);
  const [selectedWikiId, setSelectedWikiId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'profile' | 'matrix'>('profile');
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('');
  const [registryHidden, setRegistryHidden] = useState<Set<string>>(loadRegistryHidden);
  const [reviewPerson, setReviewPerson] = useState<string | null>(null);

  const [relTarget, setRelTarget] = useState('');
  const [relType, setRelType] = useState<StanceType>('Neutral');
  const [wikiSearchQuery, setWikiSearchQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedWiki = useMemo(() => wikis.find(w => w.id === selectedWikiId), [wikis, selectedWikiId]);

  const allAvailableEntityNames = useMemo(() => {
    const fromDocs = documents.flatMap(d => (d.manualSignals ?? []).map(s => s.value));
    const fromWikis = wikis.map(w => w.name);
    const names = Array.from(new Set([...fromDocs, ...fromWikis])).sort();
    return names.filter(name => !registryHidden.has(name));
  }, [documents, wikis, registryHidden]);

  const filteredEntityNames = useMemo(() => {
    const q = wikiSearchQuery.trim().toLowerCase();
    if (!q) return allAvailableEntityNames;
    return allAvailableEntityNames.filter(name => name.toLowerCase().includes(q));
  }, [allAvailableEntityNames, wikiSearchQuery]);

  const updateWiki = (id: string, updates: Partial<ForensicWiki>) => {
    setWikis(prev => prev.map(w => w.id === id ? { ...w, ...updates, lastUpdated: new Date().toLocaleDateString() } : w));
  };

  // Fix: Defined the missing deleteWiki handler to prune the wiki registry.
  const deleteWiki = (id: string) => {
    setWikis(prev => prev.filter(w => w.id !== id));
    if (selectedWikiId === id) setSelectedWikiId(null);
  };

  const handleFindImage = async () => {
    if (!selectedWiki) return;
    setIsSearchingImages(true);
    try {
      const urls = await GeminiService.findProfileImage(selectedWiki.name);
      if (urls.length > 0) {
        // Automatically take the first grounded URL found
        updateWiki(selectedWiki.id, { imageUrl: urls[0] });
      } else {
        alert("No public photos found in grounding link.");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsSearchingImages(false);
    }
  };

  const createBlankProfile = (name: string): ForensicWiki => ({
    id: `wiki-${Date.now()}-${name.replace(/\s+/g, '-').slice(0, 20)}`,
    name: name.trim(),
    category: 'New Profile',
    bio: '',
    keySignals: [],
    relationships: [],
    supportingDocIds: documents.filter(d => d.manualSignals.some(s => s.value === name)).map(d => d.id),
    lastUpdated: new Date().toLocaleDateString(),
    valuation: 0
  });

  const createManualWiki = () => {
    if (!manualName.trim()) return;
    const newWiki = createBlankProfile(manualName);
    setWikis(prev => [...prev, newWiki]);
    setSelectedWikiId(newWiki.id);
    setManualName('');
    setShowManualForm(false);
  };

  const addToWikiAsBlankProfile = (name: string) => {
    const newWiki = createBlankProfile(name);
    setWikis(prev => [...prev, newWiki]);
    setSelectedWikiId(newWiki.id);
  };

  /** Remove from Intel Registry list only (and delete wiki profile if any). Does not remove the subject from any document's tags/signals. */
  const removeFromRegistry = (name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const wiki = wikis.find(w => w.name === name);
    if (wiki) {
      setWikis(prev => prev.filter(w => w.id !== wiki.id));
      if (selectedWikiId === wiki.id) setSelectedWikiId(null);
    }
    const next = new Set<string>(registryHidden);
    next.add(name);
    setRegistryHidden(next);
    saveRegistryHidden(next);
  };

  const generateWiki = async (name: string) => {
    setIsGenerating(name);
    try {
      const associatedDocs = documents.filter(d => d.manualSignals.some(s => s.value === name));
      const contexts = associatedDocs.map(d => d.aiContext || d.textContent.substring(0, 500));
      const provider = getLLMProvider();
      let ragContext: string | undefined;
      if (providerUsesRetrievedContext(provider) && ragEnabled) {
        try {
          const query = `${name} ${contexts.join(' ').slice(0, 1000)}`;
          const { contextString } = await retrieve(query, maxRagChunks);
          ragContext = contextString;
        } catch (_) { /* non-fatal */ }
      }
      const result = await dispatchByProvider<{ bio?: string; keySignals?: string[]; valuation?: number }>({
        provider,
        minimizeApiCalls,
        ollama: () => generateForensicWikiOllama(getOllamaModel(), name, contexts),
        lmstudio: () => generateForensicWikiLmStudio(name, contexts, ragContext),
        grok: () => generateForensicWikiGrok(name, contexts, ragContext),
        kimi: () => generateForensicWikiKimi(name, contexts, ragContext),
        claude: () => generateForensicWikiClaude(name, contexts, ragContext),
        webllm: () => generateForensicWikiOllama(getOllamaModel(), name, contexts),
        gemini: () => GeminiService.generateForensicWiki(name, contexts),
      });
      const newId = `wiki-gen-${Date.now()}`;
      const newWiki: ForensicWiki = {
        id: newId, name, category: 'AI Generated',
        bio: result.bio || 'Incomplete profile.',
        keySignals: result.keySignals || [],
        relationships: [],
        supportingDocIds: associatedDocs.map(d => d.id),
        lastUpdated: new Date().toLocaleDateString(),
        valuation: result.valuation ?? 0
      };
      setWikis(prev => [...prev, newWiki]);
      setSelectedWikiId(newId);
    } finally {
      setIsGenerating(null);
    }
  };

  return (
    <div className={`h-full flex flex-col md:flex-row transition-colors overflow-y-auto md:overflow-hidden pb-32 ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#f8fafc] text-slate-900'}`}>
      
      <input type="file" ref={fileInputRef} onChange={(e) => {
        const file = e.target.files?.[0];
        if (!file || !selectedWikiId) return;
        const reader = new FileReader();
        reader.onload = (ev) => updateWiki(selectedWikiId, { imageUrl: ev.target?.result as string });
        reader.readAsDataURL(file);
      }} className="hidden" accept="image/*" />

      <aside className={`w-full md:w-80 max-h-[70dvh] md:max-h-none border-r flex flex-col flex-shrink-0 relative z-10 ${isDarkMode ? 'bg-slate-950 md:bg-slate-900/40 border-slate-800' : 'bg-white border-slate-200 shadow-xl'}`}>
        <div className="p-6 border-b space-y-4">
           <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                 <h2 className="text-lg font-black tracking-tighter flex items-center gap-3"><Users className="text-indigo-500" /> Intel Registry</h2>
                 <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tabular-nums ${isDarkMode ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-100 text-indigo-600'}`}>
                   {wikis.length} {wikis.length === 1 ? 'profile' : 'profiles'}
                 </span>
              </div>
              <button onClick={() => setShowManualForm(!showManualForm)} className="p-2 bg-indigo-600/10 text-indigo-500 rounded-lg">
                {showManualForm ? <X size={16} /> : <Plus size={16} />}
              </button>
           </div>
           
           {showManualForm && (
             <div className="space-y-2 animate-in slide-in-from-top-2">
               <input value={manualName} onChange={e => setManualName(e.target.value)} className={`w-full p-2.5 rounded-xl text-[10px] font-black border dark:bg-slate-950 dark:border-slate-800 outline-none`} placeholder="Identity Name..." />
               <button onClick={createManualWiki} className="w-full py-2 bg-indigo-600 text-white rounded-xl text-[10px] font-black uppercase">Create Profile</button>
             </div>
           )}

           <WikiProfileBrowser
             documents={documents}
             wikis={wikis}
             graphSerialized={graphSerialized}
             onGraphChange={onGraphChange}
             isDarkMode={isDarkMode}
             onOpen={(name) => {
               const wiki = wikis.find((item) => item.name === name);
               if (wiki) setSelectedWikiId(wiki.id);
               else addToWikiAsBlankProfile(name);
             }}
             onReview={setReviewPerson}
           />

           <div className="relative">
             <Search size={14} className={`absolute left-3 top-1/2 -translate-y-1/2 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`} />
             <input
               value={wikiSearchQuery}
               onChange={e => setWikiSearchQuery(e.target.value)}
               placeholder="Search subjects..."
               className={`w-full pl-9 pr-3 py-2 rounded-xl text-[10px] font-medium border outline-none ${isDarkMode ? 'bg-slate-950 border-slate-800 placeholder:text-slate-500' : 'bg-slate-50 border-slate-200 placeholder:text-slate-400'}`}
             />
           </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2 scrollbar-hide pb-20">
           {filteredEntityNames.length === 0 ? (
             <p className={`py-8 text-center text-[9px] font-black uppercase ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
               {wikiSearchQuery.trim() ? 'No subjects match your search' : 'No subjects in registry'}
             </p>
           ) : filteredEntityNames.map(name => {
             const wiki = wikis.find(w => w.name === name);
             const isSelected = selectedWiki?.name === name;
             return (
               <div
                 key={name}
                 role="button"
                 tabIndex={0}
                 onClick={() => wiki ? setSelectedWikiId(wiki.id) : addToWikiAsBlankProfile(name)}
                 onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wiki ? setSelectedWikiId(wiki.id) : addToWikiAsBlankProfile(name); } }}
                 className={`w-full flex items-center justify-between gap-2 p-4 rounded-2xl transition-all border cursor-pointer ${isSelected ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg' : isDarkMode ? 'bg-slate-800/50 border-slate-800 hover:bg-slate-800' : 'bg-white border-slate-100 shadow-sm hover:border-slate-200'}`}
               >
                 <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className={`p-2 rounded-xl flex-shrink-0 ${isSelected ? 'bg-white/20' : 'bg-indigo-500/10 text-indigo-500'}`}><User size={14} /></div>
                    <div className="text-left min-w-0">
                       <p className="text-xs font-black truncate">{name}</p>
                       <p className={`text-[7px] font-black uppercase ${isSelected ? 'text-indigo-200' : 'text-slate-500'}`}>{wiki ? wiki.category : 'Add → blank profile'}</p>
                       {readTitleTags(graphSerialized, name).length > 0 && (
                         <p className={`text-[8px] truncate ${isSelected ? 'text-indigo-100' : 'text-indigo-500'}`}>
                           {readTitleTags(graphSerialized, name).map((tag) => tag.title).join(', ')}
                         </p>
                       )}
                    </div>
                 </div>
                 <div className="flex items-center gap-1 flex-shrink-0">
                   <button
                     type="button"
                     onClick={e => removeFromRegistry(name, e)}
                     title="Remove from registry"
                     className={`p-2 rounded-lg transition-colors ${isSelected ? 'text-white/80 hover:bg-white/20 hover:text-white' : 'text-slate-400 hover:text-rose-500 hover:bg-rose-500/10'}`}
                     aria-label={`Remove ${name} from registry`}
                   >
                     <Trash2 size={14} />
                   </button>
                   {wiki ? <Bookmark size={14} className={isSelected ? 'text-white/90' : 'text-slate-400'} /> : <Plus size={14} className="text-slate-400" />}
                 </div>
               </div>
             );
           })}
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto scrollbar-hide pb-40">
        {reviewPerson && (
          <div className="max-w-4xl mx-auto p-6 md:p-12 pb-0">
            <Level2Review
              person={reviewPerson}
              documents={documents}
              serialized={graphSerialized}
              relationships={wikis.find((wiki) => wiki.name === reviewPerson)?.relationships || []}
              isDarkMode={isDarkMode}
              onGraphChange={onGraphChange}
              onJump={onOpenDocument}
              onClose={() => setReviewPerson(null)}
            />
          </div>
        )}
        {selectedWiki ? (
          <div className="max-w-4xl mx-auto p-6 md:p-12 space-y-10 animate-in fade-in duration-500">
             <header className="flex flex-col md:flex-row items-center gap-8 md:gap-12 border-b pb-10">
                <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                   {selectedWiki.imageUrl ? (
                     <div className="w-40 h-40 rounded-[2.5rem] overflow-hidden border-4 border-indigo-500/20 shadow-2xl relative">
                       <img src={selectedWiki.imageUrl} className="w-full h-full object-cover" />
                       <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all"><Camera size={32} className="text-white" /></div>
                     </div>
                   ) : (
                     <div className="w-40 h-40 bg-indigo-600/10 rounded-[2.5rem] flex items-center justify-center text-indigo-500 border-4 border-dashed border-indigo-500/30 group-hover:bg-indigo-600/20 transition-all"><Camera size={48} /></div>
                   )}
                </div>
                <div className="text-center md:text-left flex-1 space-y-4">
                   <h1 className="text-4xl font-black tracking-tighter">{selectedWiki.name}</h1>
                   <TitleTagEditor person={selectedWiki.name} serialized={graphSerialized} onGraphChange={onGraphChange} isDarkMode={isDarkMode} />
                   <div className="flex flex-wrap gap-2 justify-center md:justify-start">
                      <button onClick={handleFindImage} disabled={isSearchingImages} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-[9px] font-black uppercase flex items-center gap-2 shadow-lg">
                        {isSearchingImages ? <RefreshCw size={12} className="animate-spin" /> : <Search size={12} />} Find Photo
                      </button>
                      <button type="button" onClick={() => setReviewPerson(selectedWiki.name)} className="px-4 py-2 bg-indigo-500/10 text-indigo-500 rounded-xl text-[9px] font-black uppercase border border-indigo-500/20">Level-2 review</button>
                      <button onClick={() => deleteWiki(selectedWiki.id)} className="px-4 py-2 bg-rose-500/10 text-rose-500 rounded-xl text-[9px] font-black uppercase border border-rose-500/20"><Trash2 size={12} /></button>
                   </div>
                </div>
             </header>

             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <section className="space-y-4">
                   <h3 className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-2"><FileText size={16} /> Forensic Dossier</h3>
                   <textarea 
                     value={selectedWiki.bio} 
                     onChange={e => updateWiki(selectedWiki.id, { bio: e.target.value })}
                     className={`w-full h-40 p-5 rounded-3xl border text-sm font-medium leading-relaxed italic outline-none ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100 shadow-xl'}`}
                     placeholder="Synthesize persona details..."
                   />
                </section>
                
                <section className="space-y-4">
                   <h3 className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-2"><Sparkles size={16} /> Profile Tags</h3>
                   <div className="space-y-4 p-6 rounded-3xl border dark:border-slate-800">
                      <div className="space-y-1">
                        <label className="text-[8px] font-black text-slate-400 uppercase">Category</label>
                        <input value={selectedWiki.category} onChange={e => updateWiki(selectedWiki.id, { category: e.target.value })} className="w-full bg-transparent font-black text-sm outline-none border-b dark:border-slate-800 pb-1" />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[8px] font-black text-slate-400 uppercase">Political leaning</label>
                        <select
                          value={selectedWiki.politicalLean ?? 'None'}
                          onChange={e => updateWiki(selectedWiki.id, { politicalLean: (e.target.value || undefined) as PoliticalLean | undefined })}
                          className={`w-full bg-transparent font-black text-sm outline-none border-b dark:border-slate-800 pb-1 pr-8 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}
                        >
                          {(['None', 'Left', 'Center', 'Right'] as const).map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[8px] font-black text-slate-400 uppercase">Threat/Valuation Level</label>
                        <input type="number" value={selectedWiki.valuation} onChange={e => updateWiki(selectedWiki.id, { valuation: parseInt(e.target.value) })} className="w-full bg-transparent font-black text-xl text-indigo-500 outline-none" />
                      </div>
                   </div>
                </section>
             </div>

             <section className={`p-8 rounded-[3rem] border ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100 shadow-2xl'}`}>
                <h3 className="text-[10px] font-black uppercase tracking-widest text-indigo-500 mb-6 flex items-center gap-2"><Database size={16} /> Linked Units (Evidence Registry)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                   {selectedWiki.supportingDocIds.length > 0 ? selectedWiki.supportingDocIds.map(docId => {
                     const doc = documents.find(d => d.id === docId);
                     return (
                        <div key={docId} className={`flex items-center justify-between p-4 rounded-2xl border transition-all ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-100 hover:border-indigo-500 shadow-sm'}`}>
                           <div className="flex items-center gap-3 min-w-0">
                              <FileText size={14} className="text-indigo-500" />
                              <span className="text-[10px] font-black truncate">{doc?.title || 'Unknown Ledger'}</span>
                           </div>
                           <ExternalLink size={12} className="text-slate-400" />
                        </div>
                     );
                   }) : (
                     <p className="col-span-2 py-10 text-center text-[9px] font-black uppercase text-slate-500 italic opacity-40">No units linked to this subject.</p>
                   )}
                </div>
             </section>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center p-20 text-center opacity-30"><Users size={80} className="mb-6" /><p className="text-xs font-black uppercase tracking-widest">Select subject profile from registry</p></div>
        )}
      </main>
    </div>
  );
};

export default IntelligenceWiki;


import React, { useEffect, useState } from 'react';
import { 
  Settings, Download, Upload, Trash2, 
  ShieldAlert, Database, Cpu, Key,
  Moon, Sun, ExternalLink, History,
  ShieldCheck, HeartPulse, ListChecks, Activity,
  CheckCircle2, ImageIcon, Monitor, Zap, Globe, Mic, Search,
  AlertTriangle, Archive, RefreshCw, Layers, Server, Info
} from 'lucide-react';
import { VaultService } from '../services/vaultService';
import { ollamaAvailable, ollamaListModels, getLLMProvider, getOllamaModel, LLM_PROVIDER_KEY, OLLAMA_MODEL_KEY, type LLMProvider, type OllamaModel } from '../services/ollamaService';

export { getLLMProvider, getOllamaModel, type LLMProvider };

interface Props {
  onExport: () => void;
  onImport: () => void;
  onClearVault: () => void;
  onSelectKey: () => void;
  hasApiKey: boolean;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  onForceMirrorSync: () => void;
}

const SettingsView: React.FC<Props> = ({ 
  onExport, onImport, onClearVault, onSelectKey, hasApiKey, isDarkMode, toggleDarkMode, onForceMirrorSync
}) => {
  const [persistenceHealth, setPersistenceHealth] = useState<any>(null);
  const [llmProvider, setLlmProvider] = useState<LLMProvider>(() => getLLMProvider());
  const [ollamaModel, setOllamaModel] = useState<string>(() => getOllamaModel());
  const [ollamaModels, setOllamaModels] = useState<OllamaModel[]>([]);
  const [ollamaStatus, setOllamaStatus] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle');

  useEffect(() => {
    setPersistenceHealth(VaultService.getPersistenceHealth());
  }, []);

  const handleLLMProviderChange = (p: LLMProvider) => {
    setLlmProvider(p);
    localStorage.setItem(LLM_PROVIDER_KEY, p);
  };

  const handleOllamaModelChange = (model: string) => {
    setOllamaModel(model);
    localStorage.setItem(OLLAMA_MODEL_KEY, model);
  };

  const checkOllama = async () => {
    setOllamaStatus('checking');
    const ok = await ollamaAvailable();
    setOllamaStatus(ok ? 'ok' : 'error');
    if (ok) {
      const models = await ollamaListModels();
      setOllamaModels(models);
      if (models.length > 0 && !ollamaModel) handleOllamaModelChange(models[0].name);
    } else {
      setOllamaModels([]);
    }
  };

  useEffect(() => {
    if (llmProvider === 'ollama' && ollamaModels.length === 0) checkOllama();
  }, [llmProvider]);

  const VERSION_LOG = [
    { v: "4.2.8", date: "2025-02-26", log: "Fixed Folder Mapping & consolidated API Handshaking to Settings" },
    { v: "4.2.5", date: "2025-02-25", log: "Integrated Dual-Layer Persistence Engine & Mirror Recovery" },
    { v: "4.2.0", date: "2025-02-24", log: "Restored Entity Trust Scores and Manual Keyword Ingestion" },
    { v: "4.0.0", date: "2025-01-28", log: "Initial Nexus Vault Architecture Launch" }
  ];

  const APP_DESCRIPTION = `Documind Nexus is a forensic document intelligence platform. It ingests PDFs into a local vault, runs OCR and local NLP (no API required) to extract text, people, organizations, dates, and keywords, and lets you tag signals, capture intel bits, and add timeline events. Optional AI analysis (Gemini) enriches entities, locations, and context. Use the Library to manage documents, the Reader to review and annotate, the Analysis tab for verdicts and signals, the Timeline for chronology, the Intelligence Wiki for subject profiles, and the Canvas for relationship mapping. All data is stored in your browser (IndexedDB + localStorage).`;

  const FEATURES = [
    { title: "Library & vault", desc: "Import PDFs by file or folder; dedupe and zero-size cleanup; OCR and NLP per document", icon: <Database size={14} /> },
    { title: "OCR engine", desc: "Multi-page PDF text extraction with progress; page thumbnails and transcript view", icon: <Cpu size={14} /> },
    { title: "Local NLP", desc: "People, organizations, dates, and keyword extraction without any API", icon: <ListChecks size={14} /> },
    { title: "Optional AI (Run AI)", desc: "Gemini-based analysis for entities, locations, timeline, and context when you choose", icon: <Zap size={14} /> },
    { title: "Reader", desc: "Read documents with Index, Signals, Intel, and Events sidebars; tag subjects with political lean and trust", icon: <Activity size={14} /> },
    { title: "Active Signal Ledger", desc: "People, entities, authors, publishers with lean and trust; auto-filled from NLP/OCR", icon: <ShieldCheck size={14} /> },
    { title: "Intel & Events", desc: "Information bits (Insight, Quote, etc.) and date-based events that appear in the Timeline tab", icon: <Layers size={14} /> },
    { title: "Analysis", desc: "Verdict matrix, rationale, AI context, signals, and subjects for the current document", icon: <CheckCircle2 size={14} /> },
    { title: "Timeline", desc: "Chronology ledger of all events from documents, sorted by date", icon: <History size={14} /> },
    { title: "Intelligence Wiki", desc: "Subject profiles (people, entities, authors, publishers); blank profiles on add", icon: <Globe size={14} /> },
    { title: "Analytics", desc: "Subject pie chart (people, entities, authors, publishers) and keyword density", icon: <Activity size={14} /> },
    { title: "Forensic Canvas", desc: "Relationship and entity mapping with intelligence bank", icon: <Layers size={14} /> },
    { title: "Web Research", desc: "Search grounding and intel report export", icon: <Search size={14} /> },
    { title: "Geo-Spatial", desc: "Location intel with Google Maps grounding (optional)", icon: <Globe size={14} /> },
    { title: "Voice Interrogation", desc: "Real-time audio forensic link (optional)", icon: <Mic size={14} /> },
    { title: "Vault & backup", desc: "Export/import vault, mirror sync, atomic wipe; all data in browser", icon: <ShieldCheck size={14} /> }
  ];

  return (
    <div className={`h-full overflow-y-auto p-6 md:p-12 relative scrollbar-hide ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      
      <div className="max-w-5xl mx-auto space-y-12 pb-32">
        
        <header className="flex items-center gap-6">
           <div className="p-5 bg-indigo-600 rounded-[2.5rem] shadow-2xl text-white"><Settings size={32} /></div>
           <div>
              <h2 className="text-4xl font-black tracking-tighter">System Control</h2>
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Enterprise Platform Management • Nexus v4.2.8</p>
           </div>
        </header>

        {/* What the app does */}
        <section className={`p-8 rounded-[3rem] border ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-3 mb-4">
            <Info size={18} /> What this app does
          </h3>
          <p className={`text-sm font-medium leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
            {APP_DESCRIPTION}
          </p>
        </section>

        {/* Features list */}
        <section className={`p-8 rounded-[3rem] border ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-3 mb-6">
            <ListChecks size={18} /> Features
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {FEATURES.map((f, i) => (
              <div key={i} className={`flex items-start gap-3 p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100'}`}>
                <div className="flex-shrink-0 p-2 rounded-xl bg-indigo-500/10 text-indigo-500">{f.icon}</div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-indigo-400 mb-0.5">{f.title}</p>
                  <p className={`text-[10px] font-medium leading-snug ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
           
           {/* API SECURITY NODE */}
           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-8">
                 <div className="flex items-center gap-3">
                    <Key size={20} className="text-indigo-500" />
                    <h3 className="text-xs font-black uppercase tracking-widest">Neural Key Auth</h3>
                 </div>
                 <div className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase ${hasApiKey ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500 animate-pulse'}`}>
                   {hasApiKey ? 'AUTHORIZED' : 'MISSING KEY'}
                 </div>
              </div>
              <div className="space-y-4">
                 <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest leading-relaxed">
                   Manage your Google Gemini API credentials here. This is required for Deep Scans, Voice Interrogation, and Intelligence synthesis.
                 </p>
                 <button onClick={onSelectKey} className={`w-full py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl flex items-center justify-center gap-2 transition-all ${
                   hasApiKey 
                     ? 'bg-white border border-slate-200 dark:bg-slate-800 dark:border-slate-700 text-indigo-500 hover:bg-indigo-50' 
                     : 'bg-indigo-600 text-white hover:bg-indigo-500 shadow-indigo-900/40'
                 }`}>
                    <Key size={14} /> {hasApiKey ? 'Update API Credentials' : 'Configure Neural Link'}
                 </button>
              </div>
           </section>

           {/* AI / LLM: Gemini vs Ollama (local) */}
           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-6">
                 <div className="flex items-center gap-3">
                    <Zap size={20} className="text-amber-500" />
                    <h3 className="text-xs font-black uppercase tracking-widest">AI / LLM Provider</h3>
                 </div>
              </div>
              <div className="space-y-4">
                 <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest leading-relaxed">
                    Choose cloud (Gemini) or local (Ollama) for Wiki synthesis and Case Logic hypothesis. Run AI in Reader uses the same provider when available.
                 </p>
                 <div className="flex gap-4">
                    <label className={`flex-1 p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'gemini' ? 'border-indigo-500 bg-indigo-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'gemini'} onChange={() => handleLLMProviderChange('gemini')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">Gemini (cloud)</span>
                       <p className="text-[9px] text-slate-500 mt-1">Requires API key above</p>
                    </label>
                    <label className={`flex-1 p-4 rounded-2xl border cursor-pointer transition-all ${llmProvider === 'ollama' ? 'border-emerald-500 bg-emerald-500/10' : isDarkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                       <input type="radio" name="llm" checked={llmProvider === 'ollama'} onChange={() => handleLLMProviderChange('ollama')} className="sr-only" />
                       <span className="text-[10px] font-black uppercase">Ollama (local)</span>
                       <p className="text-[9px] text-slate-500 mt-1">100% offline after model pull</p>
                    </label>
                 </div>
                 {llmProvider === 'ollama' && (
                   <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-950/50 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                      <div className="flex items-center justify-between mb-2">
                         <span className="text-[9px] font-black uppercase text-slate-500">Ollama status</span>
                         <button type="button" onClick={checkOllama} disabled={ollamaStatus === 'checking'} className="text-[9px] font-black uppercase text-indigo-500 hover:underline">
                            {ollamaStatus === 'checking' ? 'Checking…' : 'Check Ollama'}
                         </button>
                      </div>
                      {ollamaStatus === 'ok' && (
                        <>
                          <label className="text-[9px] font-black uppercase text-slate-500 block mb-1">Model</label>
                          <select value={ollamaModel} onChange={(e) => handleOllamaModelChange(e.target.value)} className={`w-full py-2 px-3 rounded-xl text-[10px] font-bold border ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
                             {ollamaModels.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
                          </select>
                          <p className="text-[8px] text-emerald-500 mt-2">Ollama is running. Install from ollama.com and run <code className="bg-black/20 px-1 rounded">ollama pull &lt;model&gt;</code> if needed.</p>
                        </>
                      )}
                      {ollamaStatus === 'error' && (
                        <p className="text-[9px] text-amber-500">Ollama not reachable. Start it with <code className="bg-black/20 px-1 rounded">ollama serve</code> and pull a model (e.g. llama3.2).</p>
                      )}
                   </div>
                 )}
              </div>
           </section>

           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-8">
                 <div className="flex items-center gap-3">
                    <HeartPulse size={20} className="text-emerald-500" />
                    <h3 className="text-xs font-black uppercase tracking-widest">Vault Integrity</h3>
                 </div>
                 <div className="px-3 py-1 bg-emerald-500/10 text-emerald-500 rounded-lg text-[8px] font-black">SYNCED</div>
              </div>
              <div className="space-y-4">
                 <div className={`p-4 rounded-2xl border bg-emerald-500/5 border-emerald-500/20 flex items-center justify-between`}>
                    <div className="flex items-center gap-3">
                       <ShieldCheck className="text-emerald-500" size={16} />
                       <span className="text-[10px] font-black uppercase">Storage Resiliency</span>
                    </div>
                    <span className="text-[8px] font-black text-emerald-500 uppercase">Optimal</span>
                 </div>
                 <button onClick={onExport} className="w-full py-4 bg-indigo-600 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl shadow-indigo-900/40 flex items-center justify-center gap-2">
                    <Download size={14} /> Create Recovery Node
                 </button>
              </div>
           </section>
        </div>

        {/* DATA RESILIENCE REPORT */}
        <section className={`p-10 rounded-[4rem] border relative overflow-hidden ${isDarkMode ? 'bg-indigo-900/10 border-indigo-500/20' : 'bg-indigo-50 border-indigo-200'}`}>
           <div className="absolute top-0 right-0 p-12 opacity-5 text-indigo-500">
              <Server size={180} />
           </div>
           <div className="relative z-10 space-y-8">
              <div className="flex items-center justify-between">
                 <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-3">
                    <ShieldCheck size={18} /> Dual-Layer Persistence Engine
                 </h3>
                 <span className="text-[8px] font-black text-indigo-400 uppercase tracking-widest bg-indigo-500/10 px-3 py-1 rounded-lg">High Resilience Active</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                 <div className="space-y-4">
                    <div className="flex items-center justify-between px-2">
                       <span className="text-[9px] font-black uppercase text-slate-500">Primary Vault (IndexedDB)</span>
                       <div className={`flex items-center gap-2 ${persistenceHealth?.primary ? 'text-emerald-500' : 'text-rose-500'}`}>
                          <div className={`w-2 h-2 rounded-full ${persistenceHealth?.primary ? 'bg-emerald-500' : 'bg-rose-500'} animate-pulse`}></div>
                          <span className="text-[9px] font-black uppercase">{persistenceHealth?.primary ? 'Optimal' : 'Offline'}</span>
                       </div>
                    </div>
                    <div className="flex items-center justify-between px-2">
                       <span className="text-[9px] font-black uppercase text-slate-500">Mirror Layer (LocalStorage)</span>
                       <div className={`flex items-center gap-2 ${persistenceHealth?.mirror ? 'text-emerald-500' : 'text-amber-500'}`}>
                          <div className={`w-2 h-2 rounded-full ${persistenceHealth?.mirror ? 'bg-emerald-500' : 'bg-amber-500'}`}></div>
                          <span className="text-[9px] font-black uppercase">{persistenceHealth?.mirror ? 'Synced' : 'Waiting...'}</span>
                       </div>
                    </div>
                 </div>

                 <div className="flex flex-col justify-center">
                    <p className="text-[10px] font-medium text-slate-500 italic mb-4">
                       "Nexus mirrors Case Logic, Canvas, Wikis, and Bounties to a secondary browser storage layer to prevent data wipes during application updates."
                    </p>
                    <button onClick={onForceMirrorSync} className="py-3 bg-indigo-600 text-white rounded-2xl text-[9px] font-black uppercase tracking-widest shadow-xl shadow-indigo-900/40 flex items-center justify-center gap-2">
                       <RefreshCw size={12} /> Force Mirror Recovery
                    </button>
                 </div>
              </div>
           </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center gap-3 mb-8">
                 <Database size={20} className="text-indigo-500" />
                 <h3 className="text-xs font-black uppercase tracking-widest">Registry Data</h3>
              </div>
              <div className="grid grid-cols-1 gap-3">
                 <button onClick={onImport} className="p-5 rounded-2xl border border-indigo-500/10 bg-indigo-500/5 hover:bg-indigo-500/10 transition-all flex items-center justify-center gap-3">
                    <Upload size={18} className="text-indigo-500" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Restore Node</span>
                 </button>
                 <button onClick={onClearVault} className="p-5 rounded-2xl border border-rose-500/10 bg-rose-500/5 hover:bg-rose-500/10 transition-all flex items-center justify-center gap-3">
                    <Trash2 size={18} className="text-rose-500" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-rose-500">Atomic Wipe</span>
                 </button>
              </div>
           </section>

           <section className={`p-8 rounded-[3rem] border shadow-sm ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-8">
                 <div className="flex items-center gap-3">
                    <History size={20} className="text-amber-500" />
                    <h3 className="text-xs font-black uppercase tracking-widest">Version Tracking Ledger</h3>
                 </div>
                 <Activity size={16} className="text-slate-400" />
              </div>
              <div className="space-y-4">
                 {VERSION_LOG.map((v, i) => (
                   <div key={i} className="flex items-center justify-between py-3 border-b dark:border-slate-800 last:border-0">
                      <div className="flex items-center gap-6">
                         <span className="text-[10px] font-mono font-black text-indigo-500 w-16">{v.v}</span>
                         <span className={`text-[10px] font-bold ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>{v.log}</span>
                      </div>
                      <span className="text-[8px] font-black text-slate-500 uppercase">{v.date}</span>
                   </div>
                 ))}
              </div>
           </section>
        </div>
      </div>
    </div>
  );
};

export default SettingsView;

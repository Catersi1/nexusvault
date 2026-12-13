
import React, { useState, useMemo } from 'react';
import { Lightbulb, Scale, Plus, Trash2, Users, Sparkles, RefreshCw, Wand2, ShieldCheck, FileText, Database, Info, BookMarked, Edit2, ChevronDown, ChevronUp } from 'lucide-react';
import { CaseLogic, DocumentData, CanvasNode, CanvasLink, RagChunk } from '../types';
import type { SerializedGraphState } from '../services/GraphService';
import { GeminiService } from '../services/geminiService';
import { getLLMProvider, getOllamaModel, generateAiHypothesisOllama } from '../services/ollamaService';
import { generateAiHypothesisLmStudio } from '../services/lmStudioService';
import { dispatchByProvider, providerUsesRetrievedContext } from '../pipeline/dispatchLlm';
import { generateAiHypothesisGrok } from '../services/GrokService';
import { generateAiHypothesisKimi } from '../services/KimiService';
import { generateAiHypothesisClaude } from '../services/ClaudeService';
import { retrieve } from '../services/RagService';
import VaultAskPanel from './VaultAskPanel';
import { buildInvestigationReport } from '../pipeline/investigationReport';

interface Props {
  logic: CaseLogic;
  setLogic: (logic: CaseLogic) => void;
  documents: DocumentData[];
  graphSerialized?: SerializedGraphState | null;
  canvasNodes: CanvasNode[];
  canvasLinks: CanvasLink[];
  ragChunks: RagChunk[];
  setRagChunks: (chunks: RagChunk[]) => void;
  isDarkMode: boolean;
  ragEnabled?: boolean;
  maxRagChunks?: number;
  minimizeApiCalls?: boolean;
}

const CaseLogicView: React.FC<Props> = ({ logic, setLogic, documents, graphSerialized = null, canvasNodes, canvasLinks, ragChunks, setRagChunks, isDarkMode, ragEnabled = false, maxRagChunks = 8, minimizeApiCalls = false }) => {
  const [newFact, setNewFact] = useState('');
  const [newActor, setNewActor] = useState('');
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [factTab, setFactTab] = useState<'manual' | 'sourced'>('manual');
  const [hoveredKeyword, setHoveredKeyword] = useState<string | null>(null);
  const [ragOpen, setRagOpen] = useState(false);
  const [editingRagId, setEditingRagId] = useState<string | null>(null);
  const [newRagTitle, setNewRagTitle] = useState('');
  const [newRagContent, setNewRagContent] = useState('');
  const [newRagCategory, setNewRagCategory] = useState('');

  const allSourcedFacts = documents.flatMap(doc => 
    (doc.manualFacts || []).map(fact => ({ fact, docTitle: doc.title, docId: doc.id }))
  );

  const addFact = (text?: string) => {
    const val = text || newFact;
    if (!val) return;
    setLogic({ ...logic, facts: [...logic.facts, val] });
    if (!text) setNewFact('');
  };

  const addActor = () => {
    if (!newActor) return;
    setLogic({ ...logic, actors: [...logic.actors, newActor] });
    setNewActor('');
  };

  const buildRagContext = (): string => {
    if (!ragChunks.length) return '';
    return ragChunks
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map(c => `[${c.title}]${c.category ? ` (${c.category})` : ''}\n${c.content}`)
      .join('\n\n---\n\n');
  };

  const synthesizeAiHypothesis = async () => {
    if (documents.length === 0) return;
    setIsSynthesizing(true);
    try {
      const provider = getLLMProvider();
      const summaries = documents.map(d => `[${d.title}]: ${d.aiContext || d.textContent?.slice(0, 500) || ''}`);
      let ragContext = buildRagContext();
      if (providerUsesRetrievedContext(provider) && ragEnabled) {
        try {
          const query = (logic.hypothesis || logic.aiHypothesis || summaries.join(' ')).slice(0, 1500);
          const { contextString } = await retrieve(query, maxRagChunks);
          if (contextString) ragContext = contextString + (ragContext ? '\n\n---\n\n' + ragContext : '');
        } catch (_) { /* non-fatal */ }
      }
      const aiResult = await dispatchByProvider({
        provider,
        minimizeApiCalls,
        ollama: () => generateAiHypothesisOllama(getOllamaModel(), summaries, ragContext),
        lmstudio: () => generateAiHypothesisLmStudio(summaries, ragContext),
        grok: () => generateAiHypothesisGrok(summaries, ragContext),
        kimi: () => generateAiHypothesisKimi(summaries, ragContext),
        claude: () => generateAiHypothesisClaude(summaries, ragContext),
        webllm: () => generateAiHypothesisOllama(getOllamaModel(), summaries, ragContext),
        gemini: () => GeminiService.generateAiHypothesis(documents, logic, canvasNodes, canvasLinks, ragContext),
      });
      setLogic({ ...logic, aiHypothesis: aiResult });
    } catch (err) {
      console.error(err);
    } finally {
      setIsSynthesizing(false);
    }
  };

  const addRagChunk = () => {
    if (!newRagTitle.trim() || !newRagContent.trim()) return;
    setRagChunks([
      ...ragChunks,
      { id: `rag-${Date.now()}`, title: newRagTitle.trim(), content: newRagContent.trim(), category: newRagCategory.trim() || undefined, order: ragChunks.length }
    ]);
    setNewRagTitle('');
    setNewRagContent('');
    setNewRagCategory('');
  };

  const updateRagChunk = (id: string, updates: Partial<RagChunk>) => {
    setRagChunks(ragChunks.map(c => c.id === id ? { ...c, ...updates } : c));
    setEditingRagId(null);
  };

  const removeRagChunk = (id: string) => {
    setRagChunks(ragChunks.filter(c => c.id !== id));
    if (editingRagId === id) setEditingRagId(null);
  };

  // Helper to parse keywords in the theory text
  const interactiveHypothesis = useMemo(() => {
    const words = logic.hypothesis.split(/(\s+)/);
    // Find keywords that exist in documents (entities or hotWords)
    const knownKeywords = new Set(documents.flatMap(d => [
      ...d.entities.map(e => e.name.toLowerCase()),
      ...d.hotWords.map(h => h.word.toLowerCase())
    ]));

    return words.map((word, i) => {
      const cleanWord = word.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (knownKeywords.has(cleanWord)) {
        return (
          <span 
            key={i} 
            className="text-indigo-500 font-bold border-b border-indigo-500/30 cursor-help relative group"
            onMouseEnter={() => setHoveredKeyword(cleanWord)}
            onMouseLeave={() => setHoveredKeyword(null)}
          >
            {word}
            {hoveredKeyword === cleanWord && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-4 w-64 p-4 rounded-2xl bg-slate-900 border border-indigo-500 shadow-2xl z-[100] animate-in zoom-in-95 duration-200">
                <div className="flex items-center gap-2 mb-2">
                   <Info size={14} className="text-indigo-400" />
                   <span className="text-[9px] font-black uppercase tracking-widest text-indigo-400">Supporting Units</span>
                </div>
                <div className="space-y-2">
                   {documents.filter(d => 
                     d.entities.some(e => e.name.toLowerCase().includes(cleanWord)) || 
                     d.hotWords.some(h => h.word.toLowerCase() === cleanWord)
                   ).slice(0, 3).map(d => (
                     <div key={d.id} className="flex items-center gap-2 p-2 rounded-lg bg-white/5 border border-white/10">
                        <FileText size={10} className="text-slate-400" />
                        <span className="text-[9px] font-bold truncate text-slate-200">{d.title}</span>
                     </div>
                   ))}
                </div>
                <div className="absolute top-full left-1/2 -translate-x-1/2 w-4 h-4 bg-slate-900 border-r border-b border-indigo-500 rotate-45 -mt-2"></div>
              </div>
            )}
          </span>
        );
      }
      return word;
    });
  }, [logic.hypothesis, documents, hoveredKeyword]);

  return (
    <div className={`h-full p-10 overflow-y-auto ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#f8fafc] text-slate-900'}`}>
      <div className="max-w-7xl mx-auto space-y-10 pb-20">
        <header className="flex justify-between items-center">
          <div className="flex items-center gap-4">
             <div className="p-4 bg-amber-500 rounded-[2rem] shadow-2xl text-white"><Lightbulb size={32} /></div>
             <div>
                <h2 className="text-3xl font-black tracking-tight">Project Logic Matrix</h2>
                <p className="text-sm text-slate-500 font-bold uppercase tracking-widest">Cross-sectional Hypothesis Mapping</p>
             </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const markdown = buildInvestigationReport(documents, logic);
                const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
                const link = document.createElement('a');
                link.href = url;
                link.download = 'investigation-report.md';
                link.click();
                URL.revokeObjectURL(url);
              }}
              className={`px-4 py-2 border rounded-xl flex items-center gap-2 text-[10px] font-black uppercase tracking-widest ${isDarkMode ? 'bg-slate-900 border-slate-800 text-slate-200' : 'bg-white border-slate-200 text-slate-700'}`}
            >
              <FileText size={14} className="text-indigo-500" />
              Export report
            </button>
            <div className={`px-4 py-2 border rounded-xl flex items-center gap-2 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
               <ShieldCheck size={14} className="text-indigo-500" />
               <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Vault Security: Active</span>
            </div>
          </div>
        </header>

        <section className={`p-6 rounded-3xl border ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`} aria-labelledby="case-file-heading">
          <label htmlFor="case-file-notes" id="case-file-heading" className="text-sm font-black uppercase tracking-widest block mb-2">Case file</label>
          <p className="text-xs text-slate-500 mb-3">Notes stay in this vault and are included in the exported report.</p>
          <textarea
            id="case-file-notes"
            value={logic.notes ?? ''}
            onChange={(event) => setLogic({ ...logic, notes: event.target.value })}
            rows={5}
            className={`w-full p-3 rounded-xl text-sm border focus-visible:ring-2 focus-visible:ring-indigo-400 ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}
            placeholder="What you are trying to prove, what is still missing, and where to look next."
          />
        </section>

        <VaultAskPanel documents={documents} graphSerialized={graphSerialized} isDarkMode={isDarkMode} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
           <div className={`border rounded-[3rem] p-10 flex flex-col ${isDarkMode ? 'bg-slate-900 border-slate-800 shadow-2xl' : 'bg-white border-slate-200 shadow-sm'}`}>
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-[10px] font-black uppercase text-indigo-500 tracking-widest flex items-center gap-2"><Scale size={16} /> Investigator Theory</h3>
                <span className="text-[8px] font-bold text-slate-500 uppercase">Hover keywords for evidence nodes</span>
              </div>
              <div className="relative flex-1 min-h-[15rem]">
                 <textarea 
                    value={logic.hypothesis} 
                    onChange={e => setLogic({ ...logic, hypothesis: e.target.value })} 
                    className={`absolute inset-0 w-full h-full p-6 rounded-[2rem] text-sm outline-none transition-all resize-none font-medium leading-relaxed opacity-0 focus:opacity-100 z-10 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-100'}`} 
                    placeholder="Detail your core observations..." 
                 />
                 <div className={`w-full h-full p-6 rounded-[2rem] text-sm font-medium leading-relaxed overflow-y-auto ${isDarkMode ? 'bg-slate-800/40 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-100 text-slate-700'}`}>
                    {interactiveHypothesis}
                 </div>
              </div>
           </div>
           
           <div className={`border rounded-[3rem] p-10 flex flex-col relative overflow-hidden ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-900 border-slate-900 text-white shadow-2xl'}`}>
              <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/10 blur-[100px] -mr-40 -mt-40"></div>
              <div className="flex items-center justify-between mb-8 relative z-10">
                 <h3 className="text-[10px] font-black uppercase text-indigo-400 tracking-widest flex items-center gap-2"><Sparkles size={16} /> AI Synthetic Hypothesis</h3>
                 <button onClick={synthesizeAiHypothesis} disabled={isSynthesizing} className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-500 transition-all shadow-xl shadow-indigo-900/40">
                    {isSynthesizing ? <RefreshCw size={14} className="animate-spin" /> : <Wand2 size={14} />} Synthesize Intel
                 </button>
              </div>
              <div className={`flex-1 p-8 rounded-[2rem] overflow-y-auto scrollbar-hide relative z-10 border ${isDarkMode ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-800/80 border-slate-700'}`}>
                 {isSynthesizing ? (
                   <div className="h-full flex flex-col items-center justify-center opacity-50"><RefreshCw size={32} className="animate-spin text-indigo-400 mb-4" /><p className="text-[10px] font-black uppercase tracking-[0.3em] text-indigo-400">Synthesizing Signal Data...</p></div>
                 ) : logic.aiHypothesis ? (
                   <p className="text-sm font-medium leading-relaxed italic text-indigo-50">"{logic.aiHypothesis}"</p>
                 ) : (
                   <div className="h-full flex flex-col items-center justify-center opacity-20 text-center"><Wand2 size={48} className="mb-4" /><p className="text-xs font-black uppercase tracking-widest">Ready for Cross-Sectional Synthesis</p></div>
                 )}
              </div>
           </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
           <div className={`p-10 border rounded-[3rem] ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center justify-between mb-8">
                 <h3 className="text-[10px] font-black uppercase text-emerald-600 tracking-widest flex items-center gap-2"><ShieldCheck size={16} /> Logic Facts</h3>
                 <div className={`flex p-1 rounded-xl border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100'}`}>
                    <button onClick={() => setFactTab('manual')} className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${factTab === 'manual' ? 'bg-white dark:bg-slate-700 shadow-sm' : 'text-slate-400'}`}>Manual</button>
                    <button onClick={() => setFactTab('sourced')} className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${factTab === 'sourced' ? 'bg-white dark:bg-slate-700 shadow-sm' : 'text-slate-400'}`}>Sourced ({allSourcedFacts.length})</button>
                 </div>
              </div>

              {factTab === 'manual' ? (
                 <>
                    <div className="flex gap-4 mb-8">
                       <input value={newFact} onChange={e => setNewFact(e.target.value)} className={`flex-1 p-4 rounded-2xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100 shadow-inner'}`} placeholder="Register logic fact..." />
                       <button onClick={() => addFact()} className="p-4 bg-emerald-500 text-white rounded-2xl shadow-xl shadow-emerald-900/20"><Plus size={18} /></button>
                    </div>
                    <div className="space-y-3">
                       {logic.facts.map((f, i) => (
                         <div key={i} className={`p-4 rounded-2xl border flex items-center justify-between group transition-all ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100 shadow-sm'}`}>
                            <span className="text-xs font-bold">{f}</span>
                            <button onClick={() => setLogic({...logic, facts: logic.facts.filter((_, idx) => idx !== i)})} className="text-slate-500 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"><Trash2 size={14} /></button>
                         </div>
                       ))}
                    </div>
                 </>
              ) : (
                 <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2 scrollbar-hide">
                    {allSourcedFacts.length === 0 && <div className="p-20 text-center opacity-20"><Database size={48} className="mx-auto mb-4" /><p className="text-[10px] font-black uppercase">No document-sourced facts</p></div>}
                    {allSourcedFacts.map((f, i) => (
                       <div key={i} className={`p-5 rounded-[2rem] border group hover:border-emerald-500 transition-all ${isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-100'}`}>
                          <p className="text-xs font-bold italic leading-relaxed mb-3">"{f.fact}"</p>
                          <div className="flex items-center justify-between">
                             <div className="flex items-center gap-2">
                                <FileText size={12} className="text-indigo-500" />
                                <span className="text-[9px] font-black uppercase text-slate-500 truncate max-w-[150px]">{f.docTitle}</span>
                             </div>
                             <button onClick={() => addFact(f.fact)} className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-[8px] font-black uppercase hover:bg-emerald-500 transition-all">Add to Matrix</button>
                          </div>
                       </div>
                    ))}
                 </div>
              )}
           </div>
           <div className={`p-10 border rounded-[3rem] ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <h3 className="text-[10px] font-black uppercase text-rose-500 tracking-widest mb-8 flex items-center gap-2"><Users size={16} /> Key Actors</h3>
              <div className="flex gap-4 mb-8">
                 <input value={newActor} onChange={e => setNewActor(e.target.value)} className={`flex-1 p-4 rounded-2xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100 shadow-inner'}`} placeholder="Subject identity..." />
                 <button onClick={addActor} className="p-4 bg-rose-500 text-white rounded-2xl shadow-xl shadow-rose-900/20"><Plus size={18} /></button>
              </div>
              <div className="space-y-3">
                 {logic.actors.map((a, i) => (
                   <div key={i} className={`p-4 rounded-2xl border flex items-center justify-between group transition-all ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100 shadow-sm'}`}>
                      <span className="text-xs font-bold">{a}</span>
                      <button onClick={() => setLogic({...logic, actors: logic.actors.filter((_, idx) => idx !== i)})} className="text-slate-500 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"><Trash2 size={14} /></button>
                   </div>
                 ))}
              </div>
           </div>
        </div>

        {/* RAG knowledge base: definitions and context for the LLM */}
        <div className={`border rounded-[3rem] overflow-hidden ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <button onClick={() => setRagOpen(!ragOpen)} className="w-full px-10 py-6 flex items-center justify-between text-left">
            <h3 className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400 tracking-widest flex items-center gap-2"><BookMarked size={16} /> Case logic knowledge base (RAG)</h3>
            <span className="text-slate-500">{ragChunks.length} entries</span>
            {ragOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
          {ragOpen && (
            <div className="px-10 pb-10 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-6">
              {/* How it works */}
              <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-amber-950/20 border-amber-500/30' : 'bg-amber-50 border-amber-200'}`}>
                <p className="text-[9px] font-black uppercase text-amber-600 dark:text-amber-400 tracking-widest mb-2 flex items-center gap-2"><Info size={12} /> How the RAG form works</p>
                <ul className="text-[10px] font-medium leading-relaxed space-y-1.5 text-slate-600 dark:text-slate-400 list-none">
                  <li><strong className="text-slate-800 dark:text-slate-200">What it is:</strong> Entries you add here are sent to the AI when you click &quot;Synthesize Intel&quot; above. They tell the model how to reason (e.g. definitions, legal standards, precedent) so the hypothesis fits your case.</li>
                  <li><strong className="text-slate-800 dark:text-slate-200">How to add an entry:</strong> (1) Type a short <strong>Title</strong>. (2) Optionally set a <strong>Category</strong>. (3) Type the <strong>Content</strong> in the big box — the actual definition or rule. (4) Click the amber <strong>Add entry</strong> button.</li>
                  <li><strong className="text-slate-800 dark:text-slate-200">After adding:</strong> Click &quot;Synthesize Intel&quot; in the AI Synthetic Hypothesis panel. The AI will use your RAG entries plus your document summaries to produce the hypothesis.</li>
                  <li><strong className="text-slate-800 dark:text-slate-200">Edit/delete:</strong> Use the pencil icon to edit an entry (then &quot;Done&quot;), or the trash icon to remove it.</li>
                </ul>
                <p className="text-[9px] font-black uppercase text-amber-600 dark:text-amber-400 tracking-widest mt-4 mb-2">Example entries</p>
                <div className="space-y-3 text-[10px]">
                  <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-slate-900/50 border-slate-700' : 'bg-white/80 border-amber-200'}`}>
                    <p className="font-bold text-slate-800 dark:text-slate-200">Burden of proof</p>
                    <p className="text-[9px] text-slate-500 mb-1">Category: Definition</p>
                    <p className="text-slate-600 dark:text-slate-400 italic">&quot;The burden of proof lies with the prosecution. The standard is beyond a reasonable doubt. The defense need not prove innocence.&quot;</p>
                  </div>
                  <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-slate-900/50 border-slate-700' : 'bg-white/80 border-amber-200'}`}>
                    <p className="font-bold text-slate-800 dark:text-slate-200">Chain of custody</p>
                    <p className="text-[9px] text-slate-500 mb-1">Category: Standard</p>
                    <p className="text-slate-600 dark:text-slate-400 italic">&quot;Evidence must be accounted for from collection through analysis to court. Any gap or break in the chain can undermine admissibility.&quot;</p>
                  </div>
                  <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-slate-900/50 border-slate-700' : 'bg-white/80 border-amber-200'}`}>
                    <p className="font-bold text-slate-800 dark:text-slate-200">Case premise</p>
                    <p className="text-[9px] text-slate-500 mb-1">Category: Precedent / Case context</p>
                    <p className="text-slate-600 dark:text-slate-400 italic">&quot;This matter concerns alleged misstatement of financials in Q2–Q3. Key actors: CFO, external auditor. Timeline of disclosures is critical.&quot;</p>
                  </div>
                </div>
              </div>
              <p className="text-[9px] text-slate-500">Add definitions, legal framework, precedent, or case-specific rules. The LLM uses these when synthesizing the hypothesis.</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[9px] font-black uppercase text-slate-500 mb-1">Title (required)</label>
                  <input value={newRagTitle} onChange={e => setNewRagTitle(e.target.value)} placeholder="e.g. Burden of proof" className={`w-full p-3 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`} />
                </div>
                <div>
                  <label className="block text-[9px] font-black uppercase text-slate-500 mb-1">Category (optional)</label>
                  <input value={newRagCategory} onChange={e => setNewRagCategory(e.target.value)} placeholder="e.g. Definition, Precedent" className={`w-full p-3 rounded-xl text-xs outline-none border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`} />
                </div>
                <div className="flex flex-col justify-end">
                  <label className="block text-[9px] font-black uppercase text-slate-500 mb-1 invisible">Add</label>
                  <button onClick={addRagChunk} className="p-3 bg-amber-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-amber-400 transition-all flex items-center justify-center gap-2"><Plus size={14} /> Add entry</button>
                </div>
              </div>
              <div>
                <label className="block text-[9px] font-black uppercase text-slate-500 mb-1">Content (required) — the actual text the AI will use</label>
                <textarea value={newRagContent} onChange={e => setNewRagContent(e.target.value)} placeholder="Paste or type the definition, rule, or context (e.g. &quot;The burden of proof lies with the prosecution...&quot;)" className={`w-full min-h-[4rem] p-4 rounded-xl text-xs outline-none border resize-y ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`} />
              </div>
              <div className="space-y-3">
                {ragChunks.map((chunk) => (
                  <div key={chunk.id} className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-100'}`}>
                    {editingRagId === chunk.id ? (
                      <div className="space-y-3">
                        <input value={chunk.title} onChange={e => updateRagChunk(chunk.id, { title: e.target.value })} className={`w-full p-2 rounded-lg text-xs font-bold outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-200'}`} />
                        <input value={chunk.category ?? ''} onChange={e => updateRagChunk(chunk.id, { category: e.target.value || undefined })} placeholder="Category" className={`w-full p-2 rounded-lg text-[10px] outline-none border ${isDarkMode ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-200'}`} />
                        <textarea value={chunk.content} onChange={e => updateRagChunk(chunk.id, { content: e.target.value })} className={`w-full min-h-[3rem] p-2 rounded-lg text-xs outline-none border resize-y ${isDarkMode ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-200'}`} />
                        <div className="flex gap-2">
                          <button onClick={() => setEditingRagId(null)} className="px-3 py-1.5 rounded-lg text-[9px] font-black bg-slate-500 text-white">Done</button>
                          <button onClick={() => removeRagChunk(chunk.id)} className="px-3 py-1.5 rounded-lg text-[9px] font-black bg-rose-600 text-white">Delete</button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold">{chunk.title}</span>
                            {chunk.category && <span className={`text-[9px] px-2 py-0.5 rounded-full ${isDarkMode ? 'bg-slate-700 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>{chunk.category}</span>}
                          </div>
                          <p className="text-[10px] text-slate-500 mt-1 line-clamp-2">{chunk.content}</p>
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button onClick={() => setEditingRagId(chunk.id)} className="p-2 text-slate-400 hover:text-indigo-500 rounded-lg" title="Edit"><Edit2 size={14} /></button>
                          <button onClick={() => removeRagChunk(chunk.id)} className="p-2 text-slate-400 hover:text-rose-500 rounded-lg" title="Delete"><Trash2 size={14} /></button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {ragChunks.length === 0 && <p className="text-[10px] text-slate-500 italic">No entries yet. Add definitions or rules above to guide the LLM.</p>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CaseLogicView;

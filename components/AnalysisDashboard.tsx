
import React, { useMemo } from 'react';
import {
  ShieldCheck, Trash2, User, Hash, Zap, Activity, ShieldAlert,
  ArrowUpRight, ListChecks, Users, Gauge, FileText, BookOpen, PenLine
} from 'lucide-react';
import { DocumentData, InvestigationPriority, VerdictSlant, PoliticalLean, ManualSignal, PriorConvictions, StanceType, InformationBit, InfoBitType } from '../types';

interface Props {
  doc: DocumentData | null;
  allDocs: DocumentData[];
  onSelectDoc: (doc: DocumentData) => void;
  onUpdateDoc: (doc: DocumentData) => void;
  onInitialize: (docId: string) => void;
  onDeepScan: (doc: DocumentData) => Promise<void>;
  isDarkMode: boolean;
}

const STANCES: StanceType[] = ['Neutral', 'Pro', 'Opposition', 'Friend'];
const PRIORITIES: InvestigationPriority[] = ['Routine', 'Low', 'Medium', 'High', 'Critical'];
const SLANTS: VerdictSlant[] = ['Innocent', 'Neutral', 'Guilty'];
const LEANS: PoliticalLean[] = ['Left', 'Center', 'Right', 'None'];

const AnalysisDashboard: React.FC<Props> = ({ doc, onUpdateDoc, onDeepScan, isDarkMode }) => {
  const [filterType, setFilterType] = React.useState<InfoBitType | 'All'>('All');

  const updateField = (field: keyof DocumentData, value: any) => {
    if (!doc) return;
    onUpdateDoc({ ...doc, [field]: value });
  };

  const updateSignal = (signalId: string, updates: Partial<ManualSignal>) => {
    if (!doc) return;
    const updatedSignals = doc.manualSignals.map(s => s.id === signalId ? { ...s, ...updates } : s);
    updateField('manualSignals', updatedSignals);
  };

  const promoteBitToFact = (bitId: string) => {
    if (!doc) return;
    const bit = doc.infoFound.find(b => b.id === bitId);
    if (!bit) return;
    updateField('manualFacts', Array.from(new Set([...doc.manualFacts, bit.text])));
  };

  const filteredBits = useMemo(() => {
    if (!doc) return [];
    if (filterType === 'All') return doc.infoFound;
    return doc.infoFound.filter(b => b.type === filterType);
  }, [doc, filterType]);

  if (!doc) return (
    <div className="h-full flex flex-col items-center justify-center p-10 opacity-30 text-center">
      <ShieldAlert size={64} className="mb-6 animate-pulse text-indigo-500" />
      <h2 className="text-xl font-black uppercase tracking-[0.3em]">No document selected</h2>
      <p className="text-[10px] font-black uppercase tracking-widest mt-2">Open a document in the Reader to see its analysis here.</p>
    </div>
  );

  const card = (add: string) => `rounded-2xl border p-5 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'} ${add}`;

  return (
    <div className={`flex flex-col h-full overflow-hidden ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      {/* Header: current document (same as Reader) */}
      <header className={`flex-shrink-0 border-b px-6 py-4 flex items-center gap-4 ${isDarkMode ? 'bg-slate-900/95 border-slate-800' : 'bg-white border-slate-200'}`}>
        <FileText size={22} className="text-indigo-500 flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Analysis for</div>
          <h2 className="text-base font-black truncate">{doc.title.replace(/^.*[/\\]/, '')}</h2>
          {(doc.author || doc.publisher) && (
            <p className="text-[10px] font-bold text-slate-500 mt-1">
              {[doc.author && `Author: ${doc.author}`, doc.publisher && `Publisher: ${doc.publisher}`].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <span className={`text-[10px] font-black uppercase px-3 py-1.5 rounded-lg ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>{doc.docCategory || 'Unit'}</span>
      </header>

      {/* Scrollable content: stats, summary, verdict/rationale/intel/density, then subjects at bottom */}
      <div className="flex-1 min-h-0 overflow-auto p-5">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Row 1: Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Facts', val: doc.manualFacts.length, icon: ShieldCheck, c: 'text-emerald-500' },
              { label: 'Density', val: doc.hotWords.length, icon: Hash, c: 'text-amber-500' },
              { label: 'Subjects', val: doc.manualSignals.length, icon: User, c: 'text-rose-500' },
              { label: 'Context', val: doc.hasAiAnalysis ? 'OK' : '—', icon: Zap, c: 'text-indigo-500' }
            ].map((s, i) => (
              <div key={i} className={card('')}>
                <div className="flex items-center gap-2 mb-1">
                  <s.icon className={s.c} size={18} />
                  <span className="text-[10px] font-black uppercase text-slate-500">{s.label}</span>
                </div>
                <span className={`text-xl font-black ${s.c}`}>{s.val}</span>
              </div>
            ))}
          </div>

          {/* Document summary: larger */}
          <div className={card(isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-slate-200')}>
            <h3 className="text-[11px] font-black uppercase text-indigo-500 mb-3 flex items-center gap-2"><BookOpen size={16} /> Document summary</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className={isDarkMode ? 'bg-indigo-950/30 border border-indigo-500/20 rounded-xl p-5' : 'bg-indigo-50 border border-indigo-200 rounded-xl p-5'}>
                <div className="text-[9px] font-black uppercase text-indigo-500 mb-2">Summary (from Process / LLM)</div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap min-h-[6rem]">{doc.aiContext?.trim() || '— Run Process on this document to generate a summary.'}</p>
              </div>
              <div>
                <div className="text-[9px] font-black uppercase text-slate-500 mb-2 flex items-center gap-1.5"><PenLine size={12} /> Analyst summary (editable)</div>
                <textarea
                  value={doc.manualSummary ?? ''}
                  onChange={e => updateField('manualSummary', e.target.value)}
                  placeholder="Add your own summary or notes for this document..."
                  className={`w-full min-h-[8rem] resize-y rounded-xl p-4 text-sm leading-relaxed outline-none border ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                />
              </div>
            </div>
          </div>

          {/* Verdict, Rationale, Signal density, Intel: 2x2 grid for more space */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Verdict Matrix */}
            <div className={card('')}>
              <h3 className="text-[11px] font-black uppercase text-indigo-500 mb-4 flex items-center gap-2"><Gauge size={16} /> Verdict Matrix</h3>
              <div className="space-y-4">
                <div>
                  <div className="text-[9px] font-black text-slate-500 mb-1.5">Priority</div>
                  <div className="flex flex-wrap gap-2">
                    {PRIORITIES.map(p => (
                      <button key={p} onClick={() => updateField('investigationPriority', p)} className={`px-3 py-2 rounded-lg text-[10px] font-black min-h-[2.25rem] ${doc.investigationPriority === p ? 'bg-indigo-600 text-white' : isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{p}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] font-black text-slate-500 mb-1.5">Verdict</div>
                  <div className="flex gap-2">
                    {SLANTS.map(s => (
                      <button key={s} onClick={() => updateField('verdictSlant', s)} className={`flex-1 py-2.5 rounded-lg text-[10px] font-black min-h-[2.5rem] ${doc.verdictSlant === s ? (s === 'Guilty' ? 'bg-rose-600' : s === 'Innocent' ? 'bg-emerald-600' : 'bg-indigo-600') : 'bg-slate-700'} text-white`}>{s}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] font-black text-slate-500 mb-1.5">Bias</div>
                  <div className="flex flex-wrap gap-2">
                    {LEANS.map(l => (
                      <button key={l} onClick={() => updateField('docBias', l)} className={`px-3 py-2 rounded-lg text-[10px] font-black min-h-[2.25rem] ${doc.docBias === l ? 'bg-indigo-600 text-white' : isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{l}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Rationale */}
            <div className={card('')}>
              <h3 className="text-[11px] font-black uppercase text-slate-500 mb-2 flex items-center gap-2"><ListChecks size={16} /> Rationale</h3>
              <textarea value={doc.significanceRationale || ''} onChange={e => updateField('significanceRationale', e.target.value)} placeholder="Verdict justification..." className={`w-full min-h-[8rem] resize-y rounded-xl p-4 text-sm outline-none border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`} />
            </div>

            {/* Signal density */}
            <div className={card('')}>
              <h3 className="text-[11px] font-black uppercase text-slate-500 mb-3 flex items-center gap-2"><Activity size={16} /> Signal density</h3>
              <div className="space-y-2">
                {doc.hotWords.slice(0, 12).map((hw, i) => (
                  <div key={i} className="flex justify-between items-center gap-3 py-2">
                    <span className="text-sm truncate">{hw.word}</span>
                    <span className="text-indigo-500 font-black text-sm">{hw.count}</span>
                  </div>
                ))}
                {doc.hotWords.length === 0 && <span className="text-sm text-slate-500">—</span>}
              </div>
            </div>

            {/* Intel stream */}
            <div className={card('')}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-[11px] font-black uppercase text-indigo-500 flex items-center gap-2"><ArrowUpRight size={16} /> Intel</h3>
                <div className="flex gap-2">
                  {(['All', 'Crucial', 'Insight'] as const).map(t => (
                    <button key={t} onClick={() => setFilterType(t)} className={`px-3 py-2 rounded-lg text-[10px] font-black min-h-[2.25rem] ${filterType === t ? 'bg-indigo-600 text-white' : isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{t}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-3 max-h-[16rem] overflow-y-auto">
                {filteredBits.slice(0, 16).map(bit => (
                  <div key={bit.id} className={`p-4 rounded-xl border ${isDarkMode ? 'border-slate-800 bg-slate-800/30' : 'border-slate-200 bg-slate-50/50'}`}>
                    <div className="flex items-center justify-between gap-3 mb-1.5">
                      <span className={`px-2.5 py-1 rounded-lg text-[9px] font-black ${bit.type === 'Crucial' ? 'bg-rose-500 text-white' : 'bg-indigo-500 text-white'}`}>{bit.type}</span>
                      <button onClick={() => promoteBitToFact(bit.id)} className="text-[10px] font-black text-indigo-500 hover:underline py-1">→ Fact</button>
                    </div>
                    <p className="text-sm italic line-clamp-3">"{bit.text}"</p>
                  </div>
                ))}
                {filteredBits.length === 0 && <span className="text-sm text-slate-500 block py-2">—</span>}
              </div>
            </div>
          </div>

          {/* Subjects: full-width at bottom with dedicated space */}
          <div className={card('min-h-[20rem]')}>
            <h3 className="text-[11px] font-black uppercase text-slate-500 mb-4 flex items-center gap-2"><Users size={16} /> Subjects</h3>
            <div className="space-y-3 max-h-[22rem] overflow-y-auto">
              {[...(doc.manualSignals || [])].sort((a, b) => (a.value || '').localeCompare(b.value || '', undefined, { sensitivity: 'base' })).map(sig => (
                <div key={sig.id} className={`flex items-center justify-between gap-4 p-4 rounded-xl border ${isDarkMode ? 'border-slate-800 bg-slate-800/30' : 'border-slate-200 bg-slate-50/50'}`}>
                  <span className="text-sm font-bold truncate min-w-0">{sig.value}</span>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <select value={sig.priorConvictions ?? 'Unknown'} onChange={e => updateSignal(sig.id, { priorConvictions: e.target.value as PriorConvictions })} className={`text-[10px] font-black rounded-lg border py-2 pr-8 pl-3 min-h-[2.5rem] ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-slate-100 border-slate-200'}`} title="Prior convictions">
                      <option value="Unknown">Unknown</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                    <select value={sig.bias} onChange={e => updateSignal(sig.id, { bias: e.target.value })} className={`text-[10px] font-black rounded-lg border py-2 pr-8 pl-3 min-h-[2.5rem] ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-slate-100 border-slate-200'}`} title="Stance">
                      {STANCES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <select value={sig.politicalBias ?? 'None'} onChange={e => updateSignal(sig.id, { politicalBias: e.target.value as PoliticalLean })} className={`text-[10px] font-black rounded-lg border py-2 pr-8 pl-3 min-h-[2.5rem] ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-slate-100 border-slate-200'}`} title="Political leaning">
                      {LEANS.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                    <button onClick={() => updateField('manualSignals', doc.manualSignals.filter(s => s.id !== sig.id))} className="p-2.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-500/10" title="Remove subject"><Trash2 size={16} /></button>
                  </div>
                </div>
              ))}
              <button onClick={() => updateField('manualSignals', [{ id: `sig-${Date.now()}`, value: 'New Subject', category: 'Person', bias: 'Neutral', trustScore: 50, priorConvictions: 'Unknown' }, ...doc.manualSignals])} className="w-full py-4 border-2 border-dashed border-indigo-500/50 text-indigo-500 rounded-xl text-sm font-black hover:bg-indigo-500/10 transition-colors">+ Subject</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AnalysisDashboard;


import React, { useMemo } from 'react';
import {
  ShieldCheck, Trash2, User, Hash, Zap, Activity, ShieldAlert,
  ArrowUpRight, ListChecks, Users, Gauge, FileText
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

  const card = (add: string) => `rounded-xl border p-3 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'} ${add}`;

  return (
    <div className={`flex flex-col h-full overflow-hidden ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      {/* Header: current document (same as Reader) */}
      <header className={`flex-shrink-0 border-b px-4 py-2 flex items-center gap-3 ${isDarkMode ? 'bg-slate-900/95 border-slate-800' : 'bg-white border-slate-200'}`}>
        <FileText size={18} className="text-indigo-500 flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[9px] font-black uppercase text-slate-500 tracking-widest">Analysis for</div>
          <h2 className="text-sm font-black truncate">{doc.title.replace(/^.*[/\\]/, '')}</h2>
        </div>
        <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>{doc.docCategory || 'Unit'}</span>
      </header>

      {/* Single-screen grid: all analysis in one view */}
      <div className="flex-1 min-h-0 overflow-auto p-3">
        <div className="grid grid-cols-12 gap-3 h-full min-h-[600px] content-start">
          {/* Row 1: Stats */}
          {[
            { label: 'Facts', val: doc.manualFacts.length, icon: ShieldCheck, c: 'text-emerald-500' },
            { label: 'Density', val: doc.hotWords.length, icon: Hash, c: 'text-amber-500' },
            { label: 'Subjects', val: doc.manualSignals.length, icon: User, c: 'text-rose-500' },
            { label: 'Context', val: doc.hasAiAnalysis ? 'OK' : '—', icon: Zap, c: 'text-indigo-500' }
          ].map((s, i) => (
            <div key={i} className={`col-span-3 ${card('')}`}>
              <div className="flex items-center gap-2 mb-0.5">
                <s.icon className={s.c} size={14} />
                <span className="text-[8px] font-black uppercase text-slate-500">{s.label}</span>
              </div>
              <span className={`text-lg font-black ${s.c}`}>{s.val}</span>
            </div>
          ))}

          {/* Row 2: Verdict Matrix */}
          <div className={`col-span-12 md:col-span-5 ${card('')}`}>
            <h3 className="text-[9px] font-black uppercase text-indigo-500 mb-2 flex items-center gap-1"><Gauge size={12} /> Verdict Matrix</h3>
            <div className="space-y-2">
              <div>
                <div className="text-[7px] font-black text-slate-500 mb-0.5">Priority</div>
                <div className="flex flex-wrap gap-1">
                  {PRIORITIES.map(p => (
                    <button key={p} onClick={() => updateField('investigationPriority', p)} className={`px-2 py-1 rounded text-[7px] font-black ${doc.investigationPriority === p ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}>{p}</button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[7px] font-black text-slate-500 mb-0.5">Verdict</div>
                <div className="flex gap-1">
                  {SLANTS.map(s => (
                    <button key={s} onClick={() => updateField('verdictSlant', s)} className={`flex-1 py-1.5 rounded text-[7px] font-black ${doc.verdictSlant === s ? (s === 'Guilty' ? 'bg-rose-600' : s === 'Innocent' ? 'bg-emerald-600' : 'bg-indigo-600') : 'bg-slate-700'} text-white`}>{s}</button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[7px] font-black text-slate-500 mb-0.5">Bias</div>
                <div className="flex flex-wrap gap-1">
                  {LEANS.map(l => (
                    <button key={l} onClick={() => updateField('docBias', l)} className={`px-2 py-1 rounded text-[7px] font-black ${doc.docBias === l ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}>{l}</button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Rationale */}
          <div className={`col-span-12 md:col-span-4 ${card('')}`}>
            <h3 className="text-[9px] font-black uppercase text-slate-500 mb-1.5 flex items-center gap-1"><ListChecks size={12} /> Rationale</h3>
            <textarea value={doc.significanceRationale || ''} onChange={e => updateField('significanceRationale', e.target.value)} placeholder="Verdict justification..." className={`w-full h-20 resize-none rounded-lg p-2 text-[9px] outline-none border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`} />
          </div>

          {/* AI Context */}
          <div className={`col-span-12 md:col-span-3 ${card(isDarkMode ? 'bg-indigo-900/20 border-indigo-500/20' : 'bg-indigo-50 border-indigo-200')}`}>
            <h3 className="text-[9px] font-black uppercase text-indigo-500 mb-1">AI Context</h3>
            <p className="text-[9px] italic leading-snug line-clamp-4">{doc.aiContext || '—'}</p>
            <div className="text-[8px] font-black text-indigo-500 mt-1">{doc.docCategory || 'Unit'}</div>
          </div>

          {/* Signal density */}
          <div className={`col-span-12 md:col-span-4 ${card('')}`}>
            <h3 className="text-[9px] font-black uppercase text-slate-500 mb-2 flex items-center gap-1"><Activity size={12} /> Signal density</h3>
            <div className="space-y-1">
              {doc.hotWords.slice(0, 6).map((hw, i) => (
                <div key={i} className="flex justify-between items-center gap-2">
                  <span className="text-[9px] truncate">{hw.word}</span>
                  <span className="text-indigo-500 font-black text-[8px]">{hw.count}</span>
                </div>
              ))}
              {doc.hotWords.length === 0 && <span className="text-[8px] text-slate-500">—</span>}
            </div>
          </div>

          {/* Intel stream */}
          <div className={`col-span-12 md:col-span-5 ${card('')}`}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[9px] font-black uppercase text-indigo-500 flex items-center gap-1"><ArrowUpRight size={12} /> Intel</h3>
              <div className="flex gap-0.5">
                {(['All', 'Crucial', 'Insight'] as const).map(t => (
                  <button key={t} onClick={() => setFilterType(t)} className={`px-1.5 py-0.5 rounded text-[7px] font-black ${filterType === t ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}>{t}</button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {filteredBits.slice(0, 8).map(bit => (
                <div key={bit.id} className={`p-2 rounded-lg border ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-1.5 py-0.5 rounded text-[6px] font-black ${bit.type === 'Crucial' ? 'bg-rose-500 text-white' : 'bg-indigo-500 text-white'}`}>{bit.type}</span>
                    <button onClick={() => promoteBitToFact(bit.id)} className="text-[7px] font-black text-indigo-500 hover:underline">→ Fact</button>
                  </div>
                  <p className="text-[9px] italic mt-1 line-clamp-2">"{bit.text}"</p>
                </div>
              ))}
              {filteredBits.length === 0 && <span className="text-[8px] text-slate-500">—</span>}
            </div>
          </div>

          {/* Subjects */}
          <div className={`col-span-12 md:col-span-3 ${card('')}`}>
            <h3 className="text-[9px] font-black uppercase text-slate-500 mb-2 flex items-center gap-1"><Users size={12} /> Subjects</h3>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {[...(doc.manualSignals || [])].sort((a, b) => (a.value || '').localeCompare(b.value || '', undefined, { sensitivity: 'base' })).map(sig => (
                <div key={sig.id} className={`flex items-center justify-between gap-1 p-2 rounded border ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                  <span className="text-[9px] font-bold truncate">{sig.value}</span>
                  <div className="flex items-center gap-0.5 flex-shrink-0">
                    <select value={sig.priorConvictions ?? 'Unknown'} onChange={e => updateSignal(sig.id, { priorConvictions: e.target.value as PriorConvictions })} className={`text-[7px] font-black rounded border-0 py-0.5 pr-4 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`} title="Prior convictions">
                      <option value="Unknown">Unknown</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                    <select value={sig.bias} onChange={e => updateSignal(sig.id, { bias: e.target.value })} className={`text-[7px] font-black rounded border-0 py-0.5 pr-4 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`}>
                      {STANCES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <button onClick={() => updateField('manualSignals', doc.manualSignals.filter(s => s.id !== sig.id))} className="text-slate-400 hover:text-rose-500"><Trash2 size={10} /></button>
                  </div>
                </div>
              ))}
              <button onClick={() => updateField('manualSignals', [{ id: `sig-${Date.now()}`, value: 'New Subject', category: 'Person', bias: 'Neutral', trustScore: 50, priorConvictions: 'Unknown' }, ...doc.manualSignals])} className="w-full py-2 border border-dashed border-indigo-500/50 text-indigo-500 rounded-lg text-[8px] font-black">+ Subject</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AnalysisDashboard;

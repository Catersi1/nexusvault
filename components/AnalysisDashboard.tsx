
import React, { useMemo, useState } from 'react';
import {
  ShieldCheck, Trash2, User, Hash, Zap, Activity, ShieldAlert,
  ArrowUpRight, ListChecks, Users, Gauge, FileText, BookOpen, PenLine, Pencil, Save
} from 'lucide-react';
import { DocumentData, InvestigationPriority, VerdictSlant, PoliticalLean, ManualSignal, PriorConvictions, StanceType, InformationBit, InfoBitType, RagChunk } from '../types';
import { GeminiService } from '../services/geminiService';

interface Props {
  doc: DocumentData | null;
  allDocs: DocumentData[];
  onSelectDoc: (doc: DocumentData) => void;
  onUpdateDoc: (doc: DocumentData) => void;
  onInitialize: (docId: string) => void;
  onDeepScan: (doc: DocumentData) => Promise<void>;
  isDarkMode: boolean;
  /** Case Logic knowledgebase RAG chunks (manual + auto). Read-only here. */
  ragChunks?: RagChunk[];
}

const STANCES: StanceType[] = ['Neutral', 'Pro', 'Opposition', 'Friend'];
const PRIORITIES: InvestigationPriority[] = ['Routine', 'Low', 'Medium', 'High', 'Critical'];
const SLANTS: VerdictSlant[] = ['Innocent', 'Neutral', 'Guilty'];
const LEANS: PoliticalLean[] = ['Left', 'Center', 'Right', 'None'];

const CATEGORIES: ManualSignal['category'][] = ['Person', 'Entity', 'Location', 'Publisher', 'Author', 'Document', 'Official Record', 'Topic'];

function computeSentiment(text: string | undefined | null): { score: number; label: 'Negative' | 'Neutral' | 'Positive'; explanation: string } {
  const raw = (text || '').toLowerCase();
  if (!raw.trim()) return { score: 0, label: 'Neutral', explanation: 'No summary text available to analyze.' };
  const positive = ['progress', 'improved', 'resolved', 'cooperate', 'alignment', 'favorable', 'benefit', 'opportunity', 'strength', 'support', 'stabilize', 'compliance', 'growth', 'success'];
  const negative = ['risk', 'fraud', 'violat', 'breach', 'failure', 'collapse', 'sanction', 'launder', 'conflict', 'threat', 'violence', 'instability', 'deficit', 'loss', 'corrupt', 'crime'];
  let posHits = 0;
  let negHits = 0;
  for (const w of positive) {
    const m = raw.match(new RegExp(w, 'g'));
    if (m) posHits += m.length;
  }
  for (const w of negative) {
    const m = raw.match(new RegExp(w, 'g'));
    if (m) negHits += m.length;
  }
  const total = posHits + negHits;
  if (!total) return { score: 0, label: 'Neutral', explanation: 'No strong positive or negative signals detected in the summary.' };
  const rawScore = (posHits - negHits) / total;
  const clamped = Math.max(-1, Math.min(1, rawScore));
  const label: 'Negative' | 'Neutral' | 'Positive' =
    clamped > 0.15 ? 'Positive' : clamped < -0.15 ? 'Negative' : 'Neutral';
  const explanation =
    label === 'Positive'
      ? 'Summary language is tilted toward stability, cooperation, or improvement.'
      : label === 'Negative'
      ? 'Summary language is tilted toward risk, conflict, or adverse events.'
      : 'Positive and negative cues roughly balance out in the summary.';
  return { score: clamped, label, explanation };
}

const AnalysisDashboard: React.FC<Props> = ({ doc, onUpdateDoc, onDeepScan, isDarkMode, ragChunks = [] }) => {
  const [filterType, setFilterType] = React.useState<InfoBitType | 'All'>('All');
  const [editingSignalId, setEditingSignalId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ value: string; category: ManualSignal['category'] }>({ value: '', category: 'Person' });
  const [nonEntityPreview, setNonEntityPreview] = useState<ManualSignal[] | null>(null);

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

  React.useEffect(() => { setEditingSignalId(null); setNonEntityPreview(null); }, [doc?.id]);

  const openNonEntityPreview = () => {
    const toRemove = (doc?.manualSignals ?? []).filter(s => GeminiService.isLikelyNonEntity(s.value));
    setNonEntityPreview(toRemove);
  };

  const confirmRemoveNonEntities = () => {
    if (!doc || !nonEntityPreview?.length) { setNonEntityPreview(null); return; }
    const ids = new Set(nonEntityPreview.map(s => s.id));
    updateField('manualSignals', (doc.manualSignals ?? []).filter(s => !ids.has(s.id)));
    setNonEntityPreview(null);
  };

  if (!doc) return (
    <div className="h-full flex flex-col items-center justify-center p-10 opacity-30 text-center">
      <ShieldAlert size={64} className="mb-6 animate-pulse text-indigo-500" />
      <h2 className="text-xl font-black uppercase tracking-[0.3em]">No document selected</h2>
      <p className="text-[10px] font-black uppercase tracking-widest mt-2">Open a document in the Reader to see its analysis here.</p>
    </div>
  );

  const card = (add: string) => `rounded-2xl border p-5 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'} ${add}`;

  const sentimentSource = doc.aiContext?.trim() || doc.manualSummary?.trim() || (doc.textContent || '').slice(0, 4000);
  const sentiment = computeSentiment(sentimentSource);
  const sentimentPercent = Math.round(((sentiment.score + 1) / 2) * 100);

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
          {/* Row 1: Stats + AI sentiment */}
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
            {/* Sentiment card spans full row on small screens */}
            <div className={`${card('')} col-span-2 sm:col-span-4`}>
              <div className="flex items-center justify-between gap-4 flex-wrap mb-2">
                <div className="flex items-center gap-2">
                  <Activity size={16} className={sentiment.label === 'Positive' ? 'text-emerald-500' : sentiment.label === 'Negative' ? 'text-rose-500' : 'text-slate-400'} />
                  <span className="text-[10px] font-black uppercase text-slate-500">Sentiment (summary)</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest">
                  <span className={sentiment.label === 'Positive' ? 'text-emerald-500' : sentiment.label === 'Negative' ? 'text-rose-500' : 'text-slate-400'}>
                    {sentiment.label}
                  </span>
                  <span className="text-slate-500">({sentimentPercent}% tilt)</span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex-1 h-2 rounded-full overflow-hidden bg-slate-800/40">
                  <div
                    className={`h-full transition-all duration-300 ${
                      sentiment.label === 'Positive'
                        ? 'bg-emerald-500'
                        : sentiment.label === 'Negative'
                        ? 'bg-rose-500'
                        : 'bg-slate-500'
                    }`}
                    style={{ width: `${sentimentPercent}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-500 max-w-xs">
                  {sentiment.explanation}
                </span>
              </div>
            </div>
          </div>

          {/* Document summary + Case Logic RAG (read-only) */}
          <div className={card(isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-slate-200')}>
            <h3 className="text-[11px] font-black uppercase text-indigo-500 mb-3 flex items-center gap-2"><BookOpen size={16} /> Document summary</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className={isDarkMode ? 'bg-indigo-950/30 border border-indigo-500/20 rounded-xl p-5 md:col-span-2' : 'bg-indigo-50 border border-indigo-200 rounded-xl p-5 md:col-span-2'}>
                <div className="text-[9px] font-black uppercase text-indigo-500 mb-2">Summary (from Process / LLM)</div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap min-h-[6rem]">{doc.aiContext?.trim() || '— Run Process on this document to generate a summary.'}</p>
              </div>
              <div className="space-y-3">
                <div>
                  <div className="text-[9px] font-black uppercase text-slate-500 mb-2 flex items-center gap-1.5"><PenLine size={12} /> Analyst summary (editable)</div>
                  <textarea
                    value={doc.manualSummary ?? ''}
                    onChange={e => updateField('manualSummary', e.target.value)}
                    placeholder="Add your own summary or notes for this document..."
                    className={`w-full min-h-[6rem] resize-y rounded-xl p-3 text-sm leading-relaxed outline-none border ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                  />
                </div>
                <div className={isDarkMode ? 'bg-slate-950 border border-slate-700 rounded-xl p-3' : 'bg-slate-50 border border-slate-200 rounded-xl p-3'}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[9px] font-black uppercase text-slate-500">Case Logic knowledgebase (RAG)</span>
                    <span className="text-[8px] font-black uppercase text-slate-400">Read-only</span>
                  </div>
                  {ragChunks && ragChunks.length > 0 ? (
                    <div className="space-y-1 max-h-28 overflow-y-auto text-[10px]">
                      {ragChunks
                        .slice()
                        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                        .slice(0, 4)
                        .map(c => (
                          <div key={c.id} className="py-1 border-b border-slate-700/20 last:border-0">
                            <div className="font-black truncate">{c.title}</div>
                            {c.category && <div className="text-[8px] uppercase text-slate-500">{c.category}</div>}
                          </div>
                        ))}
                      {ragChunks.length > 4 && (
                        <div className="text-[8px] text-slate-500 mt-1">
                          +{ragChunks.length - 4} more chunk(s) in Case Logic &rarr; Knowledgebase.
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-500">
                      No case-logic RAG notes configured yet. Add or edit knowledgebase chunks in the <span className="font-black">Case Logic</span> tab.
                    </p>
                  )}
                  <p className="mt-2 text-[8px] text-slate-500">
                    To manually adjust what feeds the AI hypothesis, edit the Knowledgebase cards in the <span className="font-black">Case Logic</span> tab. Changes there will be reflected the next time you synthesize intel.
                  </p>
                </div>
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
            <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
              <h3 className="text-[11px] font-black uppercase text-slate-500 flex items-center gap-2"><Users size={16} /> Subjects</h3>
              <button
                type="button"
                onClick={openNonEntityPreview}
                className="text-[9px] font-black uppercase text-amber-600 dark:text-amber-400 hover:underline"
                title="Preview and remove subjects that look like common words, numbers, or section headers"
              >
                Remove non-entities
              </button>
            </div>
            {nonEntityPreview !== null && (
              <div className={`mb-4 p-4 rounded-xl border space-y-3 ${isDarkMode ? 'bg-slate-800/50 border-amber-500/40' : 'bg-amber-50 border-amber-300'}`}>
                {nonEntityPreview.length === 0 ? (
                  <>
                    <p className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">No items deemed non-entities. Nothing to remove.</p>
                    <button type="button" onClick={() => setNonEntityPreview(null)} className="w-full py-2.5 rounded-xl border border-slate-400 text-slate-600 dark:text-slate-400 text-[10px] font-black uppercase">Close</button>
                  </>
                ) : (
                  <>
                    <p className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">
                      Review — {nonEntityPreview.length} item{nonEntityPreview.length === 1 ? '' : 's'} deemed not a person/entity/publisher/author
                    </p>
                    <p className="text-[9px] text-slate-500 dark:text-slate-400 mb-1">
                      Click an entry to keep it (remove it from this cleanup list). Remaining entries will be deleted.
                    </p>
                    <ul className="max-h-40 overflow-y-auto space-y-2">
                      {nonEntityPreview.map(s => (
                        <li
                          key={s.id}
                          onClick={() =>
                            setNonEntityPreview(prev =>
                              prev ? prev.filter(x => x.id !== s.id) : prev
                            )
                          }
                          className={`flex items-center justify-between gap-3 p-2 rounded-lg cursor-pointer ${
                            isDarkMode ? 'bg-slate-900/50 hover:bg-slate-900' : 'bg-white/80 hover:bg-slate-100'
                          }`}
                          title="Click to keep this subject (do not remove it)"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="text-sm font-bold truncate" title={s.value}>{s.value}</span>
                            <span className="text-[9px] font-black text-slate-500 uppercase shrink-0">{s.category}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={confirmRemoveNonEntities}
                        className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-[10px] font-black uppercase"
                      >
                        Remove these {nonEntityPreview.length}
                      </button>
                      <button
                        type="button"
                        onClick={() => setNonEntityPreview(null)}
                        className="flex-1 py-2.5 rounded-xl border border-slate-400 text-slate-600 dark:text-slate-400 text-[10px] font-black uppercase"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="space-y-3 max-h-[22rem] overflow-y-auto">
              {[...(doc.manualSignals || [])].sort((a, b) => (a.value || '').localeCompare(b.value || '', undefined, { sensitivity: 'base' })).map(sig => {
                const isEditing = editingSignalId === sig.id;
                return (
                <div key={sig.id} className={`p-4 rounded-xl border space-y-3 ${isDarkMode ? 'border-slate-800 bg-slate-800/30' : 'border-slate-200 bg-slate-50/50'}`}>
                  {isEditing ? (
                    <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
                      <input
                        value={editDraft.value}
                        onChange={e => setEditDraft(d => ({ ...d, value: e.target.value }))}
                        placeholder="Subject name..."
                        className={`flex-1 min-w-[8rem] p-2 rounded-lg text-sm font-bold border outline-none ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-200'}`}
                      />
                      <select
                        value={editDraft.category}
                        onChange={e => setEditDraft(d => ({ ...d, category: e.target.value as ManualSignal['category'] }))}
                        className={`p-2 rounded-lg text-[10px] font-black border ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-200'}`}
                      >
                        {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <button onClick={() => { const v = editDraft.value.trim(); if (v) { updateSignal(sig.id, { value: v, category: editDraft.category }); setEditingSignalId(null); } }} className="p-2 rounded-lg bg-indigo-600 text-white" title="Save"><Save size={14} /></button>
                      <button onClick={() => setEditingSignalId(null)} className="p-2 rounded-lg border border-slate-400 text-slate-500 text-[10px] font-black">Cancel</button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => { setEditingSignalId(sig.id); setEditDraft({ value: sig.value, category: sig.category }); }}
                          className="flex-1 min-w-0 text-left rounded-lg p-2 -m-2 hover:bg-indigo-500/10 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                          title="Click to edit name or type"
                        >
                          <span className="text-sm font-bold truncate block">{sig.value}</span>
                          <span className="text-[9px] font-black text-slate-500 uppercase">{sig.category}</span>
                        </button>
                        <button onClick={() => updateField('manualSignals', doc.manualSignals.filter(s => s.id !== sig.id))} className="p-2.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-500/10 flex-shrink-0" title={`Remove ${sig.value}`}><Trash2 size={16} /></button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <label className="space-y-1">
                          <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                            Prior convictions for {sig.value}
                          </span>
                          <select
                            value={sig.priorConvictions ?? 'Unknown'}
                            onChange={e => updateSignal(sig.id, { priorConvictions: e.target.value as PriorConvictions })}
                            className={`w-full text-[10px] font-black rounded-lg border py-2 pr-8 pl-3 min-h-[2.5rem] ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-slate-100 border-slate-200'}`}
                            title={`Prior convictions for ${sig.value}`}
                          >
                            <option value="Unknown">Unknown</option>
                            <option value="Yes">Yes</option>
                            <option value="No">No</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                            Stance for {sig.value}
                          </span>
                          <select
                            value={sig.bias}
                            onChange={e => updateSignal(sig.id, { bias: e.target.value })}
                            className={`w-full text-[10px] font-black rounded-lg border py-2 pr-8 pl-3 min-h-[2.5rem] ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-slate-100 border-slate-200'}`}
                            title={`Stance for ${sig.value}`}
                          >
                            {STANCES.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                            Political leaning for {sig.value}
                          </span>
                          <select
                            value={sig.politicalBias ?? 'None'}
                            onChange={e => updateSignal(sig.id, { politicalBias: e.target.value as PoliticalLean })}
                            className={`w-full text-[10px] font-black rounded-lg border py-2 pr-8 pl-3 min-h-[2.5rem] ${isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-slate-100 border-slate-200'}`}
                            title={`Political leaning for ${sig.value}`}
                          >
                            {LEANS.map(l => <option key={l} value={l}>{l}</option>)}
                          </select>
                        </label>
                      </div>
                    </>
                  )}
                </div>
              ); })}
              <button onClick={() => updateField('manualSignals', [{ id: `sig-${Date.now()}`, value: 'New Subject', category: 'Person', bias: 'Neutral', trustScore: 50, priorConvictions: 'Unknown' }, ...doc.manualSignals])} className="w-full py-4 border-2 border-dashed border-indigo-500/50 text-indigo-500 rounded-xl text-sm font-black hover:bg-indigo-500/10 transition-colors">+ Subject</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AnalysisDashboard;

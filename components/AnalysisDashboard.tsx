
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck, Trash2, User, Hash, Zap, Activity, ShieldAlert,
  ArrowUpRight, ListChecks, Users, Gauge, FileText, BookOpen, PenLine, Pencil, Save, Pin, ArrowLeftRight
} from 'lucide-react';
import {
  DocumentData,
  EntityRegistry,
  InvestigationPriority,
  VerdictSlant,
  PoliticalLean,
  ManualSignal,
  PriorConvictions,
  StanceType,
  InformationBit,
  InfoBitType,
  RagChunk,
} from '../types';
import { GeminiService } from '../services/geminiService';
import { VaultService } from '../services/vaultService';
import { suppressionsAfterRemovingSignal } from '../utils/reprocessSuppressions';
import { dedupeManualSignalsAggressive, normalizeRegistryKey } from '../utils/entityRegistryUtils';
import { computeDocumentSentiment } from '../utils/documentSentiment';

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

/** OCR / heuristic paths set short placeholder strings — not a real narrative summary. */
function isSubstantialAiContext(raw: string | undefined | null): boolean {
  const t = (raw || '').trim();
  if (t.length < 48) return false;
  const lower = t.toLowerCase();
  const placeholders = [
    'pending deep scan',
    'local signal indexing complete',
    'awaiting deep link',
    'pending deep link',
  ];
  if (placeholders.some((p) => lower.includes(p))) return false;
  return true;
}

function formatLexicalList(items: string[]): string {
  const u = [...new Set(items.map((x) => x.trim()).filter(Boolean))];
  if (u.length === 0) return '';
  if (u.length === 1) return u[0];
  if (u.length === 2) return `${u[0]} and ${u[1]}`;
  return `${u.slice(0, -1).join(', ')}, and ${u[u.length - 1]}`;
}

/** Readable overview when no LLM `aiContext` is available yet. */
function composeExtractionOverview(doc: DocumentData): string {
  const parts: string[] = [];
  const title = (doc.title || '').replace(/^.*[/\\]/, '').trim() || 'This document';
  const cat = doc.docCategory?.trim() || 'unclassified';
  parts.push(`${title} is categorized as ${cat}.`);

  const text = (doc.textContent || '').replace(/\s+/g, ' ').trim();
  if (text.length > 0) {
    const cap = text.length <= 600 ? text.length : 480;
    let excerpt = text.slice(0, cap).trim();
    if (text.length > 480) {
      const cut = excerpt.lastIndexOf(' ');
      if (cut > 200) excerpt = excerpt.slice(0, cut);
    }
    parts.push(`From the document text: ${excerpt}${text.length > excerpt.length ? '…' : ''}`);
  }

  const facts = (doc.manualFacts || []).filter(Boolean).slice(0, 10);
  if (facts.length) parts.push(`Key facts: ${facts.join(' · ')}`);

  const ent = (doc.entities || [])
    .map((e) => e.name)
    .filter(Boolean)
    .slice(0, 14);
  if (ent.length) parts.push(`People and organizations identified include ${formatLexicalList(ent)}.`);

  const loc = (doc.locations || [])
    .map((l) => l.name)
    .filter(Boolean)
    .slice(0, 10);
  if (loc.length) parts.push(`Locations mentioned: ${formatLexicalList(loc)}.`);

  const events = (doc.timeline || [])
    .filter((ev) => (ev.date || '').trim() || (ev.event || '').trim())
    .slice(0, 5);
  if (events.length) {
    const bits = events.map((ev) => {
      const d = (ev.date || '').trim();
      const evs = (ev.event || '').trim().slice(0, 140);
      return d ? `${d}: ${evs || '—'}` : evs;
    });
    parts.push(`Timeline: ${bits.join(' · ')}`);
  }

  const hw = (doc.hotWords || [])
    .slice(0, 10)
    .map((h) => h.word)
    .filter(Boolean);
  if (hw.length) parts.push(`Frequent terms: ${hw.join(', ')}.`);

  const subs = (doc.manualSignals || [])
    .map((s) => s.value)
    .filter(Boolean)
    .slice(0, 12);
  if (subs.length) parts.push(`Subjects tagged for this unit: ${formatLexicalList(subs)}.`);

  if (parts.length === 1) {
    parts.push(
      'Run Process or Run AI in the Reader for an LLM narrative, or add an analyst summary in the panel on the right.'
    );
  }

  const aiNote = (doc.aiContext || '').trim();
  if (aiNote && !isSubstantialAiContext(aiNote)) {
    parts.push(`AI status: ${aiNote}`);
  }

  return parts.join('\n\n');
}

type SummaryKind = 'ai' | 'analyst' | 'extracted' | 'empty';

function getDocumentSummaryView(doc: DocumentData): { kind: SummaryKind; text: string } {
  const ai = doc.aiContext?.trim() || '';
  if (isSubstantialAiContext(ai)) return { kind: 'ai', text: ai };
  const manual = doc.manualSummary?.trim() || '';
  if (manual) return { kind: 'analyst', text: manual };
  const built = composeExtractionOverview(doc);
  if (built.trim()) return { kind: 'extracted', text: built };
  if (ai) {
    return {
      kind: 'extracted',
      text: `${ai}\n\n— Short AI / status line only. Use Process or Run AI in the Reader for a fuller document summary.`,
    };
  }
  return { kind: 'empty', text: '' };
}

function sentimentTextSource(doc: DocumentData): string {
  const { text } = getDocumentSummaryView(doc);
  if (text.trim()) return text.replace(/\s+/g, ' ').slice(0, 8000);
  return (doc.textContent || '').slice(0, 4000);
}

const AnalysisDashboard: React.FC<Props> = ({ doc, onUpdateDoc, onDeepScan, isDarkMode, ragChunks = [] }) => {
  const [filterType, setFilterType] = React.useState<InfoBitType | 'All'>('All');
  const [editingSignalId, setEditingSignalId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ value: string; category: ManualSignal['category'] }>({ value: '', category: 'Person' });
  const [nonEntityPreview, setNonEntityPreview] = useState<ManualSignal[] | null>(null);
  const [entityRegistry, setEntityRegistry] = useState<EntityRegistry>({});

  const reloadEntityRegistry = useCallback(() => {
    void VaultService.getEntityRegistry().then(setEntityRegistry);
  }, []);

  useEffect(() => {
    reloadEntityRegistry();
    const onChanged = () => reloadEntityRegistry();
    window.addEventListener('nexus-entity-registry-changed', onChanged);
    return () => window.removeEventListener('nexus-entity-registry-changed', onChanged);
  }, [reloadEntityRegistry]);

  /** Remove duplicate / overlapping subjects (same name + category, or same name across Person/Entity/Author/Publisher). */
  useEffect(() => {
    if (!doc) return;
    const raw = doc.manualSignals || [];
    const unique = dedupeManualSignalsAggressive(raw);
    if (unique.length >= raw.length) return;
    onUpdateDoc({ ...doc, manualSignals: unique });
  }, [doc?.id, doc?.manualSignals, onUpdateDoc]);

  const updateField = (field: keyof DocumentData, value: any) => {
    if (!doc) return;
    onUpdateDoc({ ...doc, [field]: value });
  };

  const updateSignal = (signalId: string, updates: Partial<ManualSignal>) => {
    if (!doc) return;
    const updatedSignals = doc.manualSignals.map(s => s.id === signalId ? { ...s, ...updates } : s);
    updateField('manualSignals', updatedSignals);
  };

  const removeManualSignal = (signalId: string) => {
    if (!doc) return;
    const sig = doc.manualSignals.find(s => s.id === signalId);
    if (!sig) return;
    onUpdateDoc({
      ...doc,
      manualSignals: doc.manualSignals.filter(s => s.id !== signalId),
      reprocessSuppressions: suppressionsAfterRemovingSignal(doc.reprocessSuppressions, sig),
    });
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

  const pinnedSubjectCount = useMemo(() => {
    const signals = doc?.manualSignals;
    if (!signals?.length) return 0;
    let n = 0;
    for (const s of signals) {
      const k = normalizeRegistryKey(s.value || '');
      if (k && entityRegistry[k]) n++;
    }
    return n;
  }, [doc?.manualSignals, entityRegistry]);

  React.useEffect(() => { setEditingSignalId(null); setNonEntityPreview(null); }, [doc?.id]);

  const openNonEntityPreview = () => {
    const toRemove = (doc?.manualSignals ?? []).filter(s => GeminiService.isLikelyNonEntity(s.value));
    setNonEntityPreview(toRemove);
  };

  const confirmRemoveNonEntities = () => {
    if (!doc || !nonEntityPreview?.length) { setNonEntityPreview(null); return; }
    const ids = new Set(nonEntityPreview.map(s => s.id));
    let nextSuppress = doc.reprocessSuppressions;
    for (const s of nonEntityPreview) {
      nextSuppress = suppressionsAfterRemovingSignal(nextSuppress, s);
    }
    onUpdateDoc({
      ...doc,
      manualSignals: (doc.manualSignals ?? []).filter(s => !ids.has(s.id)),
      reprocessSuppressions: nextSuppress,
    });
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

  const summaryView = getDocumentSummaryView(doc);
  const sentimentSource = sentimentTextSource(doc);
  const sentiment = computeDocumentSentiment(doc, sentimentSource);
  const sentimentPercent = Math.round(((sentiment.score + 1) / 2) * 100);
  const pf = sentiment.politicalFraming;
  /** Bar is oriented Left (screen left) → Right (screen right); `pf.percent` is still “strength toward left” 0–100. */
  const framingMarkerFromLeft = 100 - pf.percent;
  const summaryHeading =
    summaryView.kind === 'ai'
      ? 'AI narrative (Process / Run AI)'
      : summaryView.kind === 'analyst'
        ? 'Analyst summary (read-only copy)'
        : summaryView.kind === 'extracted'
          ? 'Overview from extracted data'
          : 'Document summary';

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
                  <span className="text-[10px] font-black uppercase text-slate-500">Sentiment (summary + subjects)</span>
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
              <p className="text-[8px] text-slate-500 mt-2 leading-relaxed">
                <span className="font-black uppercase tracking-tight text-slate-400">How: </span>
                {sentiment.sourceDetail}
              </p>
              <p className="text-[8px] text-slate-500 mt-1.5 leading-relaxed flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <ArrowLeftRight size={10} className="text-slate-400 flex-shrink-0" />
                <span className="font-black uppercase tracking-tight text-slate-400">Framing:</span>
                <span className={pf.label === 'Uncurated' ? 'text-slate-500' : pf.label === 'Left-leaning' ? 'text-emerald-500' : pf.label === 'Right-leaning' ? 'text-rose-500' : 'text-amber-500'}>
                  {pf.label}
                </span>
                {pf.label !== 'Uncurated' && (
                  <span className="text-slate-500">({pf.percent}% toward Left on spectrum)</span>
                )}
              </p>
            </div>
          </div>

          {/* Document summary + Case Logic RAG (read-only) */}
          <div className={card(isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-slate-200')}>
            <h3 className="text-[11px] font-black uppercase text-indigo-500 mb-3 flex items-center gap-2"><BookOpen size={16} /> Document summary</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className={isDarkMode ? 'bg-indigo-950/30 border border-indigo-500/20 rounded-xl p-5 md:col-span-2' : 'bg-indigo-50 border border-indigo-200 rounded-xl p-5 md:col-span-2'}>
                <div className="text-[9px] font-black uppercase text-indigo-500 mb-2">{summaryHeading}</div>
                {summaryView.kind === 'analyst' ? (
                  <div className="min-h-[6rem] space-y-3">
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{summaryView.text}</p>
                    <p className="text-[9px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Edit this text in the <span className="font-black">Analyst summary</span> panel on the right. Run{' '}
                      <span className="font-black">Process</span> or <span className="font-black">Run AI</span> in the Reader for an automated AI narrative (shown here when available).
                    </p>
                    {doc.aiContext?.trim() && !isSubstantialAiContext(doc.aiContext) ? (
                      <p className="text-[9px] text-slate-500 dark:text-slate-400 border-t border-indigo-500/20 pt-2">
                        AI context (status): {doc.aiContext.trim()}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <p className="text-sm leading-relaxed whitespace-pre-wrap min-h-[6rem]">
                      {summaryView.text ||
                        '— Run Process or Run AI in the Reader for an LLM-written summary, add an analyst summary on the right, or ensure the document has text and extracted entities.'}
                    </p>
                    {summaryView.kind === 'extracted' && (
                      <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-3 leading-relaxed">
                        This overview is assembled locally from category, text excerpt, entities, locations, timeline, hot words, and subjects — it is not an LLM narrative.
                        {doc.aiContext?.trim() && !isSubstantialAiContext(doc.aiContext) ? (
                          <>
                            {' '}
                            <span className="opacity-80">
                              (AI context field: “{doc.aiContext.trim().slice(0, 120)}
                              {doc.aiContext.trim().length > 120 ? '…' : ''}”)
                            </span>
                          </>
                        ) : null}
                      </p>
                    )}
                  </>
                )}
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

          <div className={card('')}>
            <div className="flex items-center justify-between gap-4 flex-wrap mb-4">
              <h3 className="text-[11px] font-black uppercase text-indigo-500 flex items-center gap-2"><Activity size={16} /> Document Sentiment</h3>
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest">
                <span className={sentiment.label === 'Positive' ? 'text-emerald-500' : sentiment.label === 'Negative' ? 'text-rose-500' : 'text-slate-400'}>
                  {sentiment.label}
                </span>
                <span className="text-slate-500">({sentimentPercent}% tilt)</span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-[10rem_1fr] gap-5 items-start">
              <div className={`rounded-2xl border p-4 text-center ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <div className={`text-3xl font-black ${sentiment.label === 'Positive' ? 'text-emerald-500' : sentiment.label === 'Negative' ? 'text-rose-500' : 'text-slate-400'}`}>
                  {sentimentPercent}%
                </div>
                <p className="text-[8px] font-black uppercase tracking-widest text-slate-500 mt-1">Sentiment tilt</p>
              </div>
              <div className="space-y-3">
                <div className="h-2 rounded-full overflow-hidden bg-slate-800/40">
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
                <p className="text-sm leading-relaxed">{sentiment.reasonSummary}</p>
                <p className="text-[10px] text-slate-500">{sentiment.explanation}</p>
                <p className="text-[9px] text-violet-600/90 dark:text-violet-400/90 leading-relaxed">
                  <span className="font-black uppercase">Signal source: </span>
                  {sentiment.sourceDetail}
                  {' '}
                  <span className="text-slate-500">
                    Tune keyword lists and weights in <code className="text-[8px] bg-slate-200/30 dark:bg-slate-800 px-1 rounded">utils/documentSentiment.ts</code>.
                    Subject <span className="font-black">Stance</span> (Pro / Opposition / Friend) and <span className="font-black">Verdict</span> below steer valence.{' '}
                    <span className="font-black">Author / publisher lean</span> is set in the Reader; <span className="font-black">Bias</span> below adds document-level lean — those feed <span className="font-black">political framing</span> together with your analyst summary text.
                  </span>
                </p>

                <div className={`rounded-xl border p-4 space-y-2 ${isDarkMode ? 'bg-slate-950/80 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <ArrowLeftRight size={14} className="text-indigo-500" />
                      <span className="text-[10px] font-black uppercase text-slate-500">Political framing (Left ↔ Right)</span>
                    </div>
                    <span
                      className={`text-[10px] font-black uppercase ${
                        pf.label === 'Uncurated'
                          ? 'text-slate-500'
                          : pf.label === 'Left-leaning'
                            ? 'text-emerald-500'
                            : pf.label === 'Right-leaning'
                              ? 'text-rose-500'
                              : 'text-amber-500'
                      }`}
                    >
                      {pf.label}
                    </span>
                  </div>
                  <p className="text-[9px] text-slate-500 leading-relaxed">
                    Combines <span className="font-black">Reader</span> author &amp; publisher political lean, <span className="font-black">Analysis</span> document bias, and left/right cue words in the same summary text you use for valence (AI, analyst, or extracted overview).
                  </p>
                  <div className="relative h-3 rounded-full overflow-visible bg-slate-800/25 dark:bg-slate-800/50">
                    <div
                      className="absolute inset-0 rounded-full opacity-40"
                      style={{
                        background:
                          'linear-gradient(90deg, rgb(52 211 153 / 0.35) 0%, rgb(148 163 184 / 0.25) 50%, rgb(244 63 94 / 0.35) 100%)',
                      }}
                    />
                    <div
                      className="absolute top-1/2 z-10 w-3 h-3 rounded-full bg-white dark:bg-slate-900 border-2 border-indigo-600 shadow-md"
                      style={{ left: `${framingMarkerFromLeft}%`, transform: 'translate(-50%, -50%)' }}
                      title={`Bar: Left on the left, Right on the right. Marker ${framingMarkerFromLeft}% from the left edge (${pf.percent}% strength toward the left pole).`}
                    />
                  </div>
                  <div className="flex justify-between text-[8px] font-black uppercase tracking-widest text-slate-500">
                    <span>Left</span>
                    <span>Right</span>
                  </div>
                  <p className="text-[9px] text-slate-500 leading-relaxed">{pf.detail}</p>
                </div>

                <div className={`rounded-xl border p-3 ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="text-[8px] font-black uppercase tracking-widest text-slate-500 mb-2">Text fed into sentiment</div>
                  <p className="text-[10px] leading-relaxed whitespace-pre-wrap">
                    {(sentimentSource.trim() || '—').slice(0, 420)}
                    {sentimentSource.trim().length > 420 ? '…' : ''}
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
              <div className="min-w-0">
                <h3 className="text-[11px] font-black uppercase text-slate-500 flex items-center gap-2"><Users size={16} /> Subjects</h3>
                <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
                  <span className="inline-flex items-center gap-1 font-black uppercase text-amber-600 dark:text-amber-400" title="Same registry as Reader → Pin global">
                    <Pin size={10} className="shrink-0" /> Pinned global
                  </span>
                  {' '}— subject name is in the vault entity registry.
                  {pinnedSubjectCount > 0 && (
                    <span className="block sm:inline font-bold text-slate-600 dark:text-slate-300">
                      <span className="hidden sm:inline"> · </span>
                      {pinnedSubjectCount} of {doc.manualSignals.length} pinned.
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={openNonEntityPreview}
                className="text-[9px] font-black uppercase text-amber-600 dark:text-amber-400 hover:underline shrink-0"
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
                const valueForPin = (isEditing ? editDraft.value : sig.value) || '';
                const pinKey = normalizeRegistryKey(valueForPin);
                const pinnedEntry = pinKey ? entityRegistry[pinKey] : undefined;
                return (
                <div key={sig.id} className={`p-4 rounded-xl border space-y-3 ${isDarkMode ? 'border-slate-800 bg-slate-800/30' : 'border-slate-200 bg-slate-50/50'}`}>
                  {isEditing ? (
                    <>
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
                    {pinnedEntry ? (
                      <p className="text-[9px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1 flex-wrap">
                        <Pin size={12} className="shrink-0" />
                        Name matches a <span className="font-black uppercase">pinned global</span> vault entry as{' '}
                        <span className="font-black uppercase">{pinnedEntry.category}</span>.
                      </p>
                    ) : null}
                    </>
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
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <span className="text-[9px] font-black text-slate-500 uppercase">{sig.category}</span>
                            {pinnedEntry && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[8px] font-black uppercase border border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-300"
                                title={`In global entity vault as ${pinnedEntry.category}. Reader → Pin global.`}
                              >
                                <Pin size={10} className="shrink-0" />
                                Pinned global
                                <span className="font-black opacity-80 normal-case">({pinnedEntry.category})</span>
                              </span>
                            )}
                          </div>
                        </button>
                        <button onClick={() => removeManualSignal(sig.id)} className="p-2.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-500/10 flex-shrink-0" title={`Remove ${sig.value}`}><Trash2 size={16} /></button>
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

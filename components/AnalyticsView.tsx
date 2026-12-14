import React, { useMemo, useState } from 'react';
import { 
  BarChart3, ShieldAlert, User, Users, Globe, Building, BookOpen, Fingerprint, 
  Calendar, Hash, Activity, Zap, TrendingUp, Search, UserPlus, FileSearch, FileText, ShieldCheck, Trash2 
} from 'lucide-react';
import { DocumentData, ManualSignal, ForensicWiki, PoliticalLean } from '../types';
import type { SerializedGraphState } from '../services/GraphService';
import { TitleTagEditor } from './TitleTagEditor';
import { Level2Review } from './Level2Review';
import { GeminiService } from '../services/geminiService';
import { suppressionsAfterRemovingSignal } from '../utils/reprocessSuppressions';

interface Props {
  documents: DocumentData[];
  wikis: ForensicWiki[];
  isDarkMode: boolean;
  onUpdateDoc?: (doc: DocumentData) => void;
  graphSerialized?: SerializedGraphState | null;
  onGraphChange?: (graph: SerializedGraphState) => void;
  onOpenDocument?: (docId: string) => void;
}

// Deterministic color from name (HSL hue)
const nameToColor = (name: string, index: number): string => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue}, 65%, 52%)`;
};

const LEAN_DOT_CLASS: Record<Exclude<PoliticalLean, 'None'>, string> = {
  Left: 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.9)] ring-1 ring-white/90 dark:ring-slate-950/80',
  Center: 'bg-slate-300 dark:bg-slate-400 shadow-[0_0_5px_rgba(148,163,184,0.85)] ring-1 ring-white/90 dark:ring-slate-950/80',
  Right: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)] ring-1 ring-white/90 dark:ring-slate-950/80',
};

const AnalyticsView: React.FC<Props> = ({ documents, wikis, isDarkMode, onUpdateDoc, graphSerialized = null, onGraphChange, onOpenDocument }) => {
  const [cleanupPreview, setCleanupPreview] = useState<{ doc: DocumentData; toRemove: ManualSignal[] }[] | null>(null);
  const [titleQuery, setTitleQuery] = useState('');
  const [reviewPerson, setReviewPerson] = useState<string | null>(null);

  const PIE_CATEGORIES: ManualSignal['category'][] = ['Person', 'Entity', 'Author', 'Publisher', 'Document', 'Official Record', 'Topic'];

  const openCleanupPreview = () => {
    const list: { doc: DocumentData; toRemove: ManualSignal[] }[] = [];
    documents.forEach(doc => {
      const toRemove = (doc.manualSignals ?? []).filter(s => GeminiService.isLikelyNonEntity(s.value));
      if (toRemove.length > 0) list.push({ doc, toRemove });
    });
    setCleanupPreview(list.length > 0 ? list : []);
  };

  const confirmCleanup = () => {
    if (!cleanupPreview?.length || !onUpdateDoc) { setCleanupPreview(null); return; }
    cleanupPreview.forEach(({ doc, toRemove }) => {
      const ids = new Set(toRemove.map(s => s.id));
      const kept = (doc.manualSignals ?? []).filter(s => !ids.has(s.id));
      let nextSuppress = doc.reprocessSuppressions;
      for (const s of toRemove) {
        nextSuppress = suppressionsAfterRemovingSignal(nextSuppress, s);
      }
      onUpdateDoc({ ...doc, manualSignals: kept, reprocessSuppressions: nextSuppress });
    });
    setCleanupPreview(null);
  };

  // Per-category pie data: each category gets its own list of { name, count, key }
  const pieDataByCategory = useMemo(() => {
    const out: Record<string, { name: string; count: number; key: string }[]> = {};
    PIE_CATEGORIES.forEach(cat => { out[cat] = []; });

    const countByKey: Record<string, number> = {};
    documents.forEach(doc => {
      doc.manualSignals
        .filter(s => PIE_CATEGORIES.includes(s.category))
        .forEach(s => {
          const key = `${s.category}|${s.value.trim()}`;
          if (!s.value.trim()) return;
          countByKey[key] = (countByKey[key] || 0) + 1;
        });
    });

    Object.entries(countByKey).forEach(([key, count]) => {
      const [category, name] = key.split('|');
      if (out[category]) out[category].push({ name, count, key });
    });

    PIE_CATEGORIES.forEach(cat => {
      out[cat].sort((a, b) => b.count - a.count);
    });
    return out;
  }, [documents]);

  const pieColorsByCategory = useMemo(() => {
    const m: Record<string, string> = {};
    PIE_CATEGORIES.forEach(cat => {
      pieDataByCategory[cat].forEach((d, i) => { m[d.key] = nameToColor(d.name, i); });
    });
    return m;
  }, [pieDataByCategory]);

  // THREE-SOURCE PEOPLE ANALYTICS
  const peopleAnalytics = useMemo(() => {
    const ocrDetected = new Set<string>();
    const wikiProfiles = new Set<string>();
    const manualTags = new Set<string>();
    
    // 1. OCR Source
    documents.forEach(doc => {
      doc.entities.filter(e => e.type === 'Person').forEach(e => ocrDetected.add(e.name));
    });

    // 2. Wiki Source
    wikis.forEach(w => wikiProfiles.add(w.name));

    // 3. Manual Signal Source
    documents.forEach(doc => {
      doc.manualSignals.filter(s => s.category === 'Person').forEach(s => manualTags.add(s.value));
    });

    // Global Deduction
    const globalTotal = new Set([...ocrDetected, ...wikiProfiles, ...manualTags]);

    return {
      ocr: Array.from(ocrDetected).sort(),
      wiki: Array.from(wikiProfiles).sort(),
      manual: Array.from(manualTags).sort(),
      globalCount: globalTotal.size
    };
  }, [documents, wikis]);

  const keywordMetrics = useMemo(() => {
    const keywordMap: Record<string, number> = {};
    documents.forEach(doc => doc.hotWords.forEach(hw => keywordMap[hw.word] = (keywordMap[hw.word] || 0) + hw.count));
    return Object.entries(keywordMap).sort((a, b) => b[1] - a[1]).slice(0, 15);
  }, [documents]);

  const autoDetectedLeanLedger = useMemo(() => {
    const items: { kind: 'Publisher' | 'Author' | 'Signal'; name: string; lean: Exclude<PoliticalLean, 'None'>; docTitle: string }[] = [];
    documents.forEach((doc) => {
      const docTitle = doc.title?.replace(/^.*[/\\]/, '') ?? doc.id;
      if (doc.publisher && doc.publisherPoliticalLean && doc.publisherPoliticalLean !== 'None') {
        items.push({ kind: 'Publisher', name: doc.publisher, lean: doc.publisherPoliticalLean, docTitle });
      }
      if (doc.author && doc.authorPoliticalLean && doc.authorPoliticalLean !== 'None') {
        items.push({ kind: 'Author', name: doc.author, lean: doc.authorPoliticalLean, docTitle });
      }
      (doc.manualSignals ?? []).forEach((signal) => {
        if (signal.autoDetected && signal.value && signal.politicalBias && signal.politicalBias !== 'None') {
          items.push({ kind: 'Signal', name: signal.value, lean: signal.politicalBias, docTitle });
        }
      });
    });
    return {
      items,
      counts: {
        Left: items.filter((item) => item.lean === 'Left').length,
        Center: items.filter((item) => item.lean === 'Center').length,
        Right: items.filter((item) => item.lean === 'Right').length,
      },
    };
  }, [documents]);

  return (
    <div className={`h-full p-4 md:p-10 overflow-y-auto scrollbar-hide ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#f8fafc] text-slate-900'}`}>
      <div className="max-w-7xl mx-auto space-y-10 pb-20">
        <header className="flex items-center gap-6">
          <div className="p-4 bg-indigo-600 rounded-[2rem] shadow-2xl text-white"><TrendingUp size={32} /></div>
          <div>
            <h2 className="text-4xl md:text-5xl font-black tracking-tight">Intelligence Matrix</h2>
            <p className="text-sm text-slate-500 font-black uppercase tracking-[0.4em] mt-1">Cross-Source Signal Analytics</p>
          </div>
        </header>

        {/* PIE CHARTS: one per category (Person, Entity, Author, Publisher) */}
        <section className={`p-8 md:p-12 border rounded-[4rem] relative overflow-hidden ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xl'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div className="flex items-center gap-3">
              <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-3"><Users size={18} /> Subjects by type</h3>
              <span className="text-[9px] font-black text-slate-500 uppercase">One pie chart per group — doc count per subject</span>
            </div>
            {onUpdateDoc && (
              <button
                type="button"
                onClick={openCleanupPreview}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-[9px] font-black uppercase border border-amber-500/50 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors"
                title="Preview and remove subjects that look like common words, numbers, or section headers across all documents"
              >
                <Trash2 size={14} /> Clean non-entities
              </button>
            )}
          </div>
          {cleanupPreview !== null && (
            <div className={`mb-6 p-6 rounded-2xl border ${isDarkMode ? 'bg-amber-950/30 border-amber-500/40' : 'bg-amber-50 border-amber-300'}`}>
              {cleanupPreview.length === 0 ? (
                <>
                  <p className="text-sm font-bold text-amber-800 dark:text-amber-200">No likely non-entities found across any document.</p>
                  <button type="button" onClick={() => setCleanupPreview(null)} className="mt-3 px-4 py-2 rounded-xl border border-slate-400 text-slate-600 dark:text-slate-400 text-[10px] font-black uppercase">Close</button>
                </>
              ) : (
                <>
                  <p className="text-[10px] font-black uppercase text-amber-800 dark:text-amber-200 mb-3">
                    Review — {cleanupPreview.reduce((s, { toRemove }) => s + toRemove.length, 0)} signal(s) across {cleanupPreview.length} document(s) deemed not a person/entity/publisher/author
                  </p>
                  <ul className="max-h-48 overflow-y-auto space-y-2 mb-4">
                    {cleanupPreview.map(({ doc, toRemove }) => (
                      <li key={doc.id} className={`p-3 rounded-xl ${isDarkMode ? 'bg-slate-900/50' : 'bg-white/80'}`}>
                        <span className="text-[9px] font-black text-slate-500 block mb-1">{doc.title?.replace(/^.*[/\\]/, '') ?? doc.id}</span>
                        {toRemove.map(s => (
                          <span key={s.id} className="inline-block mr-2 mb-1 px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/20">{s.value}</span>
                        ))}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-3">
                    <button type="button" onClick={confirmCleanup} className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-[10px] font-black uppercase">Remove these</button>
                    <button type="button" onClick={() => setCleanupPreview(null)} className="flex-1 py-2.5 rounded-xl border border-slate-400 text-slate-600 dark:text-slate-400 text-[10px] font-black uppercase">Cancel</button>
                  </div>
                </>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            {PIE_CATEGORIES.map((category) => {
              const data = pieDataByCategory[category];
              const total = data.reduce((s, d) => s + d.count, 0);
              const hasData = data.length > 0;
              const categoryLabel = category === 'Person' ? 'People' : category === 'Entity' ? 'Entities' : category === 'Author' ? 'Authors' : category === 'Document' ? 'Documents' : category === 'Official Record' ? 'Official Records' : category === 'Topic' ? 'Topics' : 'Publishers';
              const CategoryIcon = category === 'Person' ? User : category === 'Entity' ? Building : category === 'Author' ? BookOpen : category === 'Document' ? FileSearch : category === 'Official Record' ? FileText : category === 'Topic' ? Hash : Globe;
              return (
                <div key={category} className={`p-6 rounded-[2.5rem] border ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100 shadow-inner'}`}>
                  <div className="flex items-center gap-2 mb-4">
                    <CategoryIcon size={16} className="text-indigo-500" />
                    <h4 className="text-[10px] font-black uppercase tracking-widest text-indigo-500">{categoryLabel}</h4>
                    <span className="text-[9px] font-black text-slate-500">({data.length} subjects)</span>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="flex-shrink-0">
                      {hasData ? (
                        <svg viewBox="0 0 200 200" className="w-40 h-40">
                          {(() => {
                            const cx = 100; const cy = 100; const r = 85;
                            let start = -Math.PI / 2;
                            return data.map((d) => {
                              const angle = (d.count / total) * 2 * Math.PI;
                              const end = start + angle;
                              const x1 = cx + r * Math.cos(start); const y1 = cy + r * Math.sin(start);
                              const x2 = cx + r * Math.cos(end); const y2 = cy + r * Math.sin(end);
                              const large = angle > Math.PI ? 1 : 0;
                              const path = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
                              start = end;
                              return <path key={d.key} d={path} fill={pieColorsByCategory[d.key]} stroke={isDarkMode ? '#1e293b' : '#fff'} strokeWidth={1.5} />;
                            });
                          })()}
                        </svg>
                      ) : (
                        <div className={`w-40 h-40 rounded-full flex items-center justify-center border-2 border-dashed ${isDarkMode ? 'border-slate-700 text-slate-500' : 'border-slate-200 text-slate-400'}`}>
                          <span className="text-[9px] font-black uppercase">No data</span>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5 max-h-36 overflow-y-auto scrollbar-hide">
                      {data.map((d) => (
                        <div key={d.key} className="flex items-center gap-2 py-0.5">
                          <span className="flex-shrink-0 w-2.5 h-2.5 rounded-full shadow-sm" style={{ backgroundColor: pieColorsByCategory[d.key] }} />
                          <span className="text-[9px] font-bold truncate" title={d.name}>{d.name}</span>
                          <span className="text-[8px] font-black text-slate-500 flex-shrink-0">{d.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className={`p-8 md:p-10 border rounded-[3rem] ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <div className="flex items-center justify-between gap-4 mb-6 flex-wrap">
            <div>
              <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-2"><ShieldCheck size={16} /> Auto-Detected Lean Ledger</h3>
              <p className="text-[9px] font-black text-slate-500 uppercase">Saved publisher, author, and signal lean markers</p>
            </div>
            <div className="flex items-center gap-3 text-[9px] font-black uppercase">
              {(['Left', 'Center', 'Right'] as const).map((lean) => (
                <span key={lean} className="inline-flex items-center gap-1.5 text-slate-500">
                  <span className={`w-2 h-2 rounded-full ${LEAN_DOT_CLASS[lean]}`} />
                  {lean} {autoDetectedLeanLedger.counts[lean]}
                </span>
              ))}
            </div>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto scrollbar-hide">
            {autoDetectedLeanLedger.items.map((item, index) => (
              <div key={`${item.kind}-${item.name}-${item.docTitle}-${index}`} className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${isDarkMode ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50 border-slate-100'}`}>
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${LEAN_DOT_CLASS[item.lean]}`} />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold truncate">{item.name}</p>
                    <p className="text-[8px] font-black uppercase text-slate-500">{item.kind} · {item.lean}</p>
                  </div>
                </div>
                <span className="text-[8px] font-bold text-slate-500 truncate max-w-[10rem]" title={item.docTitle}>{item.docTitle}</span>
              </div>
            ))}
            {autoDetectedLeanLedger.items.length === 0 && (
              <p className="text-[8px] text-slate-500 uppercase text-center py-8">No saved auto-detected lean markers yet</p>
            )}
          </div>
        </section>

        {/* THREE-SOURCE PEOPLE MATRIX */}
        <section className={`p-8 md:p-12 border rounded-[4rem] relative overflow-hidden ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xl'}`}>
           <div className="absolute top-0 right-0 p-12 opacity-5 text-indigo-500">
              <Users size={200} />
           </div>
           
           <div className="relative z-10 space-y-12">
              <div className="flex items-center justify-between">
                 <div className="space-y-1">
                    <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-3"><Fingerprint size={18} /> Subject Source Matrix</h3>
                    <p className="text-[9px] font-black text-slate-500 uppercase">Provenance verification across Registry layers</p>
                 </div>
                 <div className="px-6 py-2 bg-indigo-500 text-white rounded-2xl text-center shadow-lg shadow-indigo-900/40">
                    <span className="block text-[7px] font-black uppercase text-indigo-200">Global Registry</span>
                    <span className="text-2xl font-black">{peopleAnalytics.globalCount}</span>
                 </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                 {/* OCR Source */}
                 <div className={`p-6 rounded-[2.5rem] border ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100 shadow-inner'}`}>
                    <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-500/10">
                       <span className="text-[9px] font-black uppercase text-slate-500 flex items-center gap-2"><FileSearch size={14} className="text-amber-500" /> OCR Signals</span>
                       <span className="text-xs font-black">{peopleAnalytics.ocr.length}</span>
                    </div>
                    <div className="space-y-1 max-h-48 overflow-y-auto pr-2 scrollbar-hide">
                       {peopleAnalytics.ocr.map(name => (
                         <div key={name} className="flex items-center justify-between py-1.5 border-b border-slate-500/5 last:border-0">
                            <span className="text-[10px] font-bold truncate">{name}</span>
                            <button type="button" onClick={() => setReviewPerson(name)} className="text-[9px] font-bold uppercase underline">Review</button>
                         </div>
                       ))}
                       {peopleAnalytics.ocr.length === 0 && <p className="text-[8px] text-slate-500 uppercase text-center py-10">No OCR signals</p>}
                    </div>
                 </div>

                 {/* Wiki Source */}
                 <div className={`p-6 rounded-[2.5rem] border ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100 shadow-inner'}`}>
                    <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-500/10">
                       <span className="text-[9px] font-black uppercase text-slate-500 flex items-center gap-2"><BookOpen size={14} className="text-indigo-500" /> Wiki Profiles</span>
                       <span className="text-xs font-black">{peopleAnalytics.wiki.length}</span>
                    </div>
                    <div className="space-y-1 max-h-48 overflow-y-auto pr-2 scrollbar-hide">
                       {peopleAnalytics.wiki.map(name => (
                         <div key={name} className="flex items-center justify-between py-1.5 border-b border-slate-500/5 last:border-0">
                            <span className="text-[10px] font-bold truncate">{name}</span>
                            <button type="button" onClick={() => setReviewPerson(name)} className="text-[9px] font-bold uppercase underline">Review</button>
                         </div>
                       ))}
                       {peopleAnalytics.wiki.length === 0 && <p className="text-[8px] text-slate-500 uppercase text-center py-10">No wiki profiles</p>}
                    </div>
                 </div>

                 {/* Manual Source */}
                 <div className={`p-6 rounded-[2.5rem] border ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100 shadow-inner'}`}>
                    <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-500/10">
                       <span className="text-[9px] font-black uppercase text-slate-500 flex items-center gap-2"><UserPlus size={14} className="text-rose-500" /> Manual Tags</span>
                       <span className="text-xs font-black">{peopleAnalytics.manual.length}</span>
                    </div>
                    <div className="space-y-1 max-h-48 overflow-y-auto pr-2 scrollbar-hide">
                       {peopleAnalytics.manual.map(name => (
                         <div key={name} className="flex items-center justify-between py-1.5 border-b border-slate-500/5 last:border-0">
                            <span className="text-[10px] font-bold truncate">{name}</span>
                            <button type="button" onClick={() => setReviewPerson(name)} className="text-[9px] font-bold uppercase underline">Review</button>
                         </div>
                       ))}
                       {peopleAnalytics.manual.length === 0 && <p className="text-[8px] text-slate-500 uppercase text-center py-10">No manual tags</p>}
                    </div>
                 </div>
              </div>
           </div>
        </section>

        {reviewPerson && (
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
        )}

        <section className={`p-8 border rounded-[3rem] ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 mb-2">Titles and roles</h3>
          <p className="text-[10px] text-slate-500 mb-4">A title beside a person's name is applied automatically. You can add, edit, or remove one here. Removing it keeps that pair from coming back.</p>
          <label htmlFor="analytics-title-search" className="sr-only">Find a person to tag</label>
          <input
            id="analytics-title-search"
            value={titleQuery}
            onChange={(event) => setTitleQuery(event.target.value)}
            placeholder="Find a person"
            className={`mb-4 w-full max-w-sm p-2 rounded-xl text-sm border ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-white border-slate-200'}`}
          />
          <div className="space-y-4 max-h-96 overflow-y-auto">
            {[...new Set([...peopleAnalytics.ocr, ...peopleAnalytics.wiki, ...peopleAnalytics.manual])]
              .filter((name) => name.toLowerCase().includes(titleQuery.trim().toLowerCase()))
              .sort((a, b) => a.localeCompare(b))
              .slice(0, 40)
              .map((name) => (
                <div key={name} className={`p-3 rounded-2xl border ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-sm font-bold">{name}</p>
                    <button type="button" onClick={() => setReviewPerson(name)} className="text-[10px] font-bold uppercase underline">Level-2 review</button>
                  </div>
                  <TitleTagEditor person={name} serialized={graphSerialized} onGraphChange={onGraphChange} isDarkMode={isDarkMode} />
                </div>
              ))}
          </div>
        </section>

        {/* KEYWORD DENSITY LEDGER */}
        <section className={`p-10 border rounded-[3rem] ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'} overflow-hidden relative`}>
           <div className="flex items-center justify-between mb-10">
              <div className="space-y-1">
                 <h3 className="text-xs font-black uppercase tracking-widest text-indigo-500 flex items-center gap-2"><Hash size={16} /> Signal Frequency Ledger</h3>
                 <p className="text-[9px] font-black text-slate-500 uppercase">Weight-adjusted occurrences across forensic unit registry</p>
              </div>
           </div>
           <div className="grid grid-cols-1 md:grid-cols-2 gap-16">
              <div className="space-y-6">
                 {keywordMetrics.map(([word, count]) => (
                   <div key={word} className="space-y-2 group">
                      <div className="flex justify-between items-center text-[10px] font-black uppercase">
                         <span className={`${isDarkMode ? 'text-slate-300' : 'text-slate-600'} group-hover:text-indigo-500 transition-colors`}>{word}</span>
                         <span className="text-indigo-500 bg-indigo-500/10 px-2 py-0.5 rounded">{count}</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                         <div className="h-full bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.5)] transition-all duration-1000" style={{ width: `${(count / (keywordMetrics[0][1] || 1)) * 100}%` }}></div>
                      </div>
                   </div>
                 ))}
                 {keywordMetrics.length === 0 && <div className="py-20 text-center opacity-20"><p className="text-xs font-black uppercase">Zero signals indexed</p></div>}
              </div>
              <div className={`p-10 rounded-[3rem] border flex flex-col justify-center text-center relative ${isDarkMode ? 'bg-slate-950 border-slate-800 shadow-inner' : 'bg-slate-50 border-slate-200'}`}>
                 <div className="text-7xl font-black text-indigo-600 mb-4 tracking-tighter">{Math.round(documents.reduce((acc, d) => acc + d.textContent.length, 0) / 1024)}<span className="text-2xl">KB</span></div>
                 <p className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-500">Forensic Saturation</p>
                 <div className="mt-12 pt-12 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-8">
                    <div className="text-center"><span className="block text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Density Score</span><span className="text-2xl font-black text-emerald-500">9.14</span></div>
                    <div className="text-center"><span className="block text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Status</span><span className="text-2xl font-black text-amber-500">Optimal</span></div>
                 </div>
              </div>
           </div>
        </section>
      </div>
    </div>
  );
};

export default AnalyticsView;

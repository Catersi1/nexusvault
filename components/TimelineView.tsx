
import React, { useState } from 'react';
import { DocumentData, TimelineEvent } from '../types';
import { filterTimelineEvents } from '../utils/timelineSearch';
import { compareTimelineDates } from '../utils/timelineDates';
import { FileText, Calendar, Plus, Info, Check, X as CloseIcon, MapPin, Pencil } from 'lucide-react';

interface Props {
  documents: DocumentData[];
  onUpdateDoc: (doc: DocumentData) => void;
  isDarkMode: boolean;
}

type FlattenedEvent = TimelineEvent & { docId?: string; docTitle?: string };

const TimelineView: React.FC<Props> = ({ documents, onUpdateDoc, isDarkMode }) => {
  const [manualEvents, setManualEvents] = useState<TimelineEvent[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newEvent, setNewEvent] = useState({ date: '', event: '', location: '', notes: '' });
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [timelineQuery, setTimelineQuery] = useState('');
  const [editDraft, setEditDraft] = useState({ date: '', event: '', location: '', userNotes: '', importance: '' as '' | 'low' | 'medium' | 'high' | 'critical', linkedDocIds: [] as string[] });

  const allEvents: FlattenedEvent[] = [
    ...documents.flatMap(doc =>
      (doc.timeline ?? []).map(e => ({ ...e, docId: doc.id, docTitle: doc.title }))
    ),
    ...manualEvents.map(e => ({ ...e }))
  ].sort((a, b) => compareTimelineDates(a.date, b.date));

  const visibleEvents = filterTimelineEvents(allEvents, timelineQuery);

  const handleAdd = () => {
    if (!newEvent.date || !newEvent.event) return;
    const ev: TimelineEvent = {
      id: `man-${Date.now()}`,
      date: newEvent.date,
      event: newEvent.event,
      location: newEvent.location || undefined,
      userNotes: newEvent.notes || undefined,
      isAiGenerated: false
    };
    setManualEvents(prev => [...prev, ev]);
    setNewEvent({ date: '', event: '', location: '', notes: '' });
    setShowAdd(false);
  };

  const startEditing = (e: FlattenedEvent) => {
    setEditingEventId(e.id);
    setEditDraft({
      date: e.date,
      event: e.event,
      location: e.location ?? '',
      userNotes: e.userNotes ?? '',
      importance: e.importance ?? '',
      linkedDocIds: e.linkedDocIds ?? []
    });
  };

  const cancelEditing = () => {
    setEditingEventId(null);
  };

  const saveEditing = (e: FlattenedEvent) => {
    if (!editDraft.event.trim()) return;
    const updates: Partial<TimelineEvent> = {
      date: editDraft.date,
      event: editDraft.event.trim(),
      location: editDraft.location.trim() || undefined,
      userNotes: editDraft.userNotes.trim() || undefined,
      importance: editDraft.importance || undefined,
      linkedDocIds: editDraft.linkedDocIds.length > 0 ? editDraft.linkedDocIds : undefined
    };
    if (e.docId) {
      const doc = documents.find(d => d.id === e.docId);
      if (doc) {
        const timeline = (doc.timeline ?? []).map(item =>
          item.id === e.id ? { ...item, ...updates } : item
        );
        onUpdateDoc({ ...doc, timeline });
      }
    } else {
      setManualEvents(prev => prev.map(item =>
        item.id === e.id ? { ...item, ...updates } : item
      ));
    }
    setEditingEventId(null);
  };

  const getLinkedDocs = (e: FlattenedEvent) => {
    const ids = new Set<string>();
    if (e.docId) ids.add(e.docId);
    (e.linkedDocIds ?? []).forEach(id => ids.add(id));
    return Array.from(ids)
      .map(id => documents.find(d => d.id === id))
      .filter(Boolean) as DocumentData[];
  };

  const getImportanceStyle = (importance?: 'low' | 'medium' | 'high' | 'critical') => {
    switch (importance) {
      case 'critical':
        return {
          dot: 'bg-rose-500',
          cardAccent: 'ring-2 ring-rose-500/40 border-rose-500/40',
          pill: 'bg-rose-500/15 text-rose-400 border-rose-500/40',
          label: 'Critical',
        };
      case 'high':
        return {
          dot: 'bg-amber-500',
          cardAccent: 'ring-2 ring-amber-500/30 border-amber-500/30',
          pill: 'bg-amber-500/15 text-amber-400 border-amber-500/40',
          label: 'High',
        };
      case 'medium':
        return {
          dot: 'bg-sky-500',
          cardAccent: 'ring-2 ring-sky-500/25 border-sky-500/25',
          pill: 'bg-sky-500/15 text-sky-400 border-sky-500/40',
          label: 'Medium',
        };
      case 'low':
        return {
          dot: 'bg-slate-400',
          cardAccent: 'border-slate-600/40',
          pill: 'bg-slate-700/40 text-slate-300 border-slate-600/60',
          label: 'Low',
        };
      default:
        return {
          dot: isDarkMode ? 'bg-slate-600' : 'bg-slate-300',
          cardAccent: '',
          pill: '',
          label: '',
        };
    }
  };

  return (
    <div className={`h-full w-full overflow-y-auto p-6 md:p-12 transition-colors flex flex-col lg:flex-row gap-6 md:gap-10 ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#f8fafc] text-slate-900'}`}>
      <div className="flex-1 max-w-4xl mx-auto w-full">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 md:mb-16 gap-4">
          <h2 className={`text-2xl md:text-4xl font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Chronology Ledger</h2>
          <button onClick={() => setShowAdd(true)} className="w-full md:w-auto px-6 py-3 bg-indigo-600 text-white rounded-2xl font-black uppercase text-xs shadow-xl shadow-indigo-900/20 flex items-center justify-center gap-2">
            <Plus size={16} /> Register Milestone
          </button>
        </header>

        <div className="mb-8 max-w-xl">
          <label htmlFor="timeline-search" className="text-[10px] font-black uppercase text-slate-500 block mb-2">Find an event</label>
          <input
            id="timeline-search"
            value={timelineQuery}
            onChange={(event) => setTimelineQuery(event.target.value)}
            placeholder="Date, place, note, or document"
            className={`w-full p-3 rounded-xl text-sm border outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}
          />
        </div>

        {showAdd && (
          <div className={`mb-10 p-8 rounded-[3rem] border animate-in slide-in-from-top-4 duration-300 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-2xl'}`}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-500">Event Date</label>
                <input type="date" value={newEvent.date} onChange={e => setNewEvent({...newEvent, date: e.target.value})} className={`w-full p-4 rounded-xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-100'}`} />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-500">Milestone Title</label>
                <input value={newEvent.event} onChange={e => setNewEvent({...newEvent, event: e.target.value})} className={`w-full p-4 rounded-xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-100'}`} placeholder="Register event..." />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-500">Location Tag</label>
                <div className="relative">
                   <MapPin size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-rose-500" />
                   <input value={newEvent.location} onChange={e => setNewEvent({...newEvent, location: e.target.value})} className={`w-full p-4 pl-10 rounded-xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-100'}`} placeholder="Geo identifier..." />
                </div>
              </div>
            </div>
            <div className="space-y-2 mb-8">
              <label className="text-[10px] font-black uppercase text-slate-500">Forensic Context</label>
              <textarea value={newEvent.notes} onChange={e => setNewEvent({...newEvent, notes: e.target.value})} className={`w-full h-24 p-4 rounded-xl text-xs outline-none resize-none ${isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-100'}`} placeholder="Investigator notes..." />
            </div>
            <div className="flex gap-4">
              <button onClick={handleAdd} className="flex-1 py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase text-xs">Verify Milestone</button>
              <button onClick={() => setShowAdd(false)} className={`px-10 py-4 rounded-2xl font-black uppercase text-xs ${isDarkMode ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>Cancel</button>
            </div>
          </div>
        )}

        <div className="relative pl-8 md:pl-16">
          <div className={`absolute left-[1.5rem] md:left-[3.5rem] top-0 bottom-0 w-[2px] ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`}></div>

          <div className="space-y-12 pb-40">
            {visibleEvents.length === 0 && (
              <p className="text-sm text-slate-500">No events match that search.</p>
            )}
            {visibleEvents.map((e: FlattenedEvent, i) => {
              const linkedDocs = getLinkedDocs(e);
              const isEditing = editingEventId === e.id;
              const heat = getImportanceStyle(e.importance);
              return (
              <div key={e.id || i} className="relative group">
                <div className={`absolute -left-[1.35rem] md:-left-[1.35rem] top-8 w-4 h-4 rounded-full ${heat.dot} border-4 border-white dark:border-slate-950 shadow-sm z-10 transition-transform group-hover:scale-125`}></div>

                {/* Document icons above event */}
                {linkedDocs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    {linkedDocs.map(doc => (
                      <span
                        key={doc.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[8px] font-bold uppercase tracking-wider ${isDarkMode ? 'bg-slate-800/80 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-600'}`}
                        title={doc.title}
                      >
                        <FileText size={12} className="flex-shrink-0 text-indigo-500" />
                        <span className="max-w-[120px] truncate">{doc.title}</span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-6 mb-4">
                   <div className="text-[10px] font-mono font-bold text-indigo-500 uppercase tracking-widest flex items-center gap-2">
                     <Calendar size={12} /> {isEditing ? editDraft.date : e.date}
                   </div>
                   {(isEditing ? editDraft.location : e.location) && (
                     <div className="px-3 py-1 bg-rose-500/10 text-rose-500 rounded-lg text-[8px] font-black uppercase border border-rose-500/20 flex items-center gap-2">
                        <MapPin size={10} /> {isEditing ? editDraft.location : e.location}
                     </div>
                   )}
                   {!isEditing && heat.label && (
                     <div className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase tracking-widest border ${heat.pill}`}>
                       {heat.label}
                     </div>
                   )}
                </div>

                <div className={`rounded-[3rem] p-8 border transition-all ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'} ${heat.cardAccent} hover:shadow-xl relative overflow-hidden`}>
                  {isEditing ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[9px] font-black uppercase text-slate-500">Date</label>
                          <input type="date" value={editDraft.date} onChange={ev => setEditDraft(d => ({ ...d, date: ev.target.value }))} className={`w-full p-3 rounded-xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`} />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] font-black uppercase text-slate-500">Location</label>
                          <input value={editDraft.location} onChange={ev => setEditDraft(d => ({ ...d, location: ev.target.value }))} placeholder="Optional" className={`w-full p-3 rounded-xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-black uppercase text-slate-500">Importance (heat)</label>
                        <select
                          value={editDraft.importance}
                          onChange={ev => setEditDraft(d => ({ ...d, importance: ev.target.value as any }))}
                          className={`w-full p-3 rounded-xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800'}`}
                        >
                          <option value="">— None —</option>
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="critical">Critical</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-black uppercase text-slate-500">Event / Milestone</label>
                        <input value={editDraft.event} onChange={ev => setEditDraft(d => ({ ...d, event: ev.target.value }))} className={`w-full p-3 rounded-xl text-sm font-bold outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`} placeholder="Event title..." />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-black uppercase text-slate-500">Context / Notes</label>
                        <textarea value={editDraft.userNotes} onChange={ev => setEditDraft(d => ({ ...d, userNotes: ev.target.value }))} rows={3} className={`w-full p-3 rounded-xl text-xs outline-none resize-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`} placeholder="Investigator notes or context..." />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[9px] font-black uppercase text-slate-500">Link documents</label>
                        <div className={`flex flex-wrap gap-2 p-3 rounded-xl max-h-28 overflow-y-auto ${isDarkMode ? 'bg-slate-800/50' : 'bg-slate-50'}`}>
                          {documents.map(doc => (
                            <label key={doc.id} className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border cursor-pointer text-[9px] font-bold ${editDraft.linkedDocIds.includes(doc.id) ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' : isDarkMode ? 'border-slate-700 text-slate-400' : 'border-slate-200 text-slate-600'}`}>
                              <input type="checkbox" checked={editDraft.linkedDocIds.includes(doc.id)} onChange={ev => setEditDraft(d => ({ ...d, linkedDocIds: ev.target.checked ? [...d.linkedDocIds, doc.id] : d.linkedDocIds.filter(id => id !== doc.id) }))} className="sr-only" />
                              <FileText size={10} />
                              <span className="max-w-[100px] truncate">{doc.title}</span>
                            </label>
                          ))}
                          {documents.length === 0 && <span className="text-[9px] text-slate-500">No documents in vault</span>}
                        </div>
                      </div>
                      <div className="flex gap-3 pt-2">
                        <button onClick={() => saveEditing(e)} className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-black uppercase text-[10px] flex items-center justify-center gap-2"><Check size={14} /> Save</button>
                        <button onClick={cancelEditing} className={`px-6 py-3 rounded-xl font-black uppercase text-[10px] ${isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                      <div className="space-y-4 flex-1">
                        <h3 className={`text-2xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{e.event}</h3>
                        {e.userNotes && <p className={`text-sm font-medium leading-relaxed italic border-l-2 border-indigo-500/30 pl-4 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>{e.userNotes}</p>}
                      </div>
                      <button onClick={() => startEditing(e)} className={`flex-shrink-0 p-2.5 rounded-xl transition-colors ${isDarkMode ? 'hover:bg-slate-800 text-slate-400 hover:text-indigo-400' : 'hover:bg-slate-100 text-slate-500 hover:text-indigo-600'}`} title="Edit event"><Pencil size={16} /></button>
                    </div>
                  )}
                </div>
              </div>
            ); })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TimelineView;

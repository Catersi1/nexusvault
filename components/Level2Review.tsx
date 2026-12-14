import React, { useEffect, useMemo, useState } from 'react';
import type { DocumentData, ForensicRelationship } from '../types';
import type { SerializedGraphState } from '../services/GraphService';
import {
  buildLevel2Items,
  readReviewMarks,
  setReviewMark,
  type ReviewItem,
  type ReviewStatus,
} from '../services/graphStore/level2Review';

const KIND_LABEL: Record<ReviewItem['kind'], string> = {
  document: 'Document',
  mention: 'Source sentence',
  link: 'Link',
  timeline: 'Timeline',
  alias: 'Alias or merge',
  title: 'Title',
};

export function Level2Review({
  person,
  documents,
  serialized,
  relationships = [],
  isDarkMode,
  onGraphChange,
  onJump,
  onClose,
}: {
  person: string;
  documents: DocumentData[];
  serialized: SerializedGraphState | null;
  relationships?: ForensicRelationship[];
  isDarkMode: boolean;
  onGraphChange?: (graph: SerializedGraphState) => void;
  onJump?: (docId: string) => void;
  onClose: () => void;
}) {
  const items = useMemo(
    () => buildLevel2Items(documents, serialized, person, relationships),
    [documents, serialized, person, relationships]
  );
  const marks = readReviewMarks(serialized, person);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [person]);

  const current = items[index];
  const move = (step: number) => setIndex((value) => Math.max(0, Math.min(items.length - 1, value + step)));
  const mark = (item: ReviewItem, status: ReviewStatus | null) => {
    onGraphChange?.(setReviewMark(serialized, person, item.id, status));
  };

  return (
    <section
      tabIndex={0}
      aria-label={`Level 2 review for ${person}`}
      onKeyDown={(event) => {
        const tag = (event.target as HTMLElement).tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.key === 'j') {
          event.preventDefault();
          move(1);
        }
        if (event.key === 'ArrowUp' || event.key === 'ArrowLeft' || event.key === 'k') {
          event.preventDefault();
          move(-1);
        }
      }}
      className={`p-4 border rounded-[2rem] space-y-3 outline-none focus:ring-2 focus:ring-indigo-500 ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-black">Level-2 review · {person}</h3>
        <div className="flex gap-2">
          <button type="button" onClick={() => move(-1)} disabled={index <= 0} className="px-3 py-1 rounded-lg text-[10px] font-black uppercase bg-slate-500/10 disabled:opacity-40">Previous</button>
          <button type="button" onClick={() => move(1)} disabled={index >= items.length - 1} className="px-3 py-1 rounded-lg text-[10px] font-black uppercase bg-slate-500/10 disabled:opacity-40">Next</button>
          <button type="button" onClick={onClose} className="px-3 py-1 rounded-lg text-[10px] font-black uppercase underline">Close</button>
        </div>
      </div>
      <p className="text-[10px] text-slate-500">{items.length} items. Arrow keys or J and K move between them. {index + 1} of {Math.max(items.length, 1)}.</p>
      {items.length === 0 && <p className="text-xs text-slate-500">Nothing in the vault is tied to {person} yet.</p>}
      <ol className="space-y-2 max-h-[28rem] overflow-y-auto">
        {items.map((item, itemIndex) => {
          const status = marks[item.id];
          const active = itemIndex === index;
          return (
            <li key={item.id}>
              <article className={`p-3 rounded-2xl border ${active ? 'border-indigo-500' : isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <button type="button" onClick={() => setIndex(itemIndex)} className="w-full text-left">
                  <p className="text-[10px] font-black uppercase text-indigo-500">{KIND_LABEL[item.kind]} · {item.heading}</p>
                  <p className="text-sm mt-1 whitespace-pre-wrap">{item.body}</p>
                </button>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" aria-pressed={status === 'reviewed'} onClick={() => mark(item, status === 'reviewed' ? null : 'reviewed')} className={`px-2 py-1 rounded-lg text-[10px] font-bold ${status === 'reviewed' ? 'bg-emerald-600 text-white' : 'bg-emerald-500/10'}`}>Reviewed</button>
                  <button type="button" aria-pressed={status === 'flagged'} onClick={() => mark(item, status === 'flagged' ? null : 'flagged')} className={`px-2 py-1 rounded-lg text-[10px] font-bold ${status === 'flagged' ? 'bg-amber-600 text-white' : 'bg-amber-500/10'}`}>Flagged</button>
                  {item.docId && onJump && (
                    <button type="button" onClick={() => onJump(item.docId!)} className="px-2 py-1 rounded-lg text-[10px] font-bold underline">Jump to source</button>
                  )}
                  {status && <span className="text-[10px] uppercase text-slate-500 self-center">{status}</span>}
                </div>
              </article>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

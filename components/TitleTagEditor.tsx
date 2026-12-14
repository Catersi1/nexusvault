import React, { useState } from 'react';
import type { SerializedGraphState } from '../services/GraphService';
import {
  assignTitleTag,
  readKnownTitles,
  readTitleTags,
  removeTitleTag,
  updateTitleTag,
} from '../services/graphStore/titleTags';

/** Add, edit, or remove a person's titles. Suggestions come from titles already stored. */
export function TitleTagEditor({
  person,
  serialized,
  onGraphChange,
  isDarkMode,
  docId,
  date,
}: {
  person: string;
  serialized: SerializedGraphState | null;
  onGraphChange?: (graph: SerializedGraphState) => void;
  isDarkMode: boolean;
  docId?: string;
  date?: string;
}) {
  const tags = readTitleTags(serialized, person);
  const suggestions = readKnownTitles(serialized);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const field = `p-2 rounded-lg text-xs border ${isDarkMode ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-200'}`;
  const listId = `titles-${person.replace(/\s+/g, '-').toLowerCase()}`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {tags.length === 0 && <span className="text-[10px] text-slate-500">No titles</span>}
        {tags.map((tag) => (
          <span key={tag.title} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-500/15 text-[10px] font-bold">
            {editing === tag.title ? (
              <form
                className="flex gap-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  onGraphChange?.(updateTitleTag(serialized, person, tag.title, editValue));
                  setEditing(null);
                }}
              >
                <label className="sr-only" htmlFor={`${listId}-edit`}>Edit title</label>
                <input id={`${listId}-edit`} value={editValue} onChange={(event) => setEditValue(event.target.value)} className={field} />
                <button type="submit" className="px-2 rounded bg-indigo-600 text-white">Save</button>
              </form>
            ) : (
              <>
                <span>{tag.title}</span>
                <span className="text-slate-400 font-medium">{tag.source === 'user' ? 'you' : 'rule'} {Math.round(tag.confidence * 100)}%</span>
                <button
                  type="button"
                  aria-label={`Edit title ${tag.title} for ${person}`}
                  onClick={() => { setEditing(tag.title); setEditValue(tag.title); }}
                  className="underline"
                >
                  Edit
                </button>
                <button
                  type="button"
                  aria-label={`Remove title ${tag.title} from ${person}`}
                  onClick={() => onGraphChange?.(removeTitleTag(serialized, person, tag.title))}
                  className="underline"
                >
                  Remove
                </button>
              </>
            )}
          </span>
        ))}
      </div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim()) return;
          onGraphChange?.(assignTitleTag(serialized, person, draft, { docId, date }));
          setDraft('');
        }}
      >
        <label className="text-[10px] font-bold uppercase text-slate-500">
          Title for {person}
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            list={listId}
            className={`mt-1 block ${field}`}
            placeholder="author, president…"
          />
        </label>
        <datalist id={listId}>
          {suggestions.map((title) => <option key={title} value={title} />)}
        </datalist>
        <button type="submit" className="self-end px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold">
          Add title
        </button>
      </form>
    </div>
  );
}

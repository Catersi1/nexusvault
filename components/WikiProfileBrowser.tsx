import React, { useMemo, useState } from 'react';
import type { DocumentData, ForensicWiki } from '../types';
import type { SerializedGraphState } from '../services/GraphService';
import { PROFILE_KINDS, canonicalProfileName, collectProfiles, type ProfileKind } from '../services/graphStore/profileBrowser';
import { readTitleTags } from '../services/graphStore/titleTags';
import { TitleTagEditor } from './TitleTagEditor';

export function WikiProfileBrowser({
  documents,
  wikis,
  graphSerialized,
  onGraphChange,
  isDarkMode,
  onOpen,
  onReview,
}: {
  documents: DocumentData[];
  wikis: ForensicWiki[];
  graphSerialized: SerializedGraphState | null;
  onGraphChange?: (graph: SerializedGraphState) => void;
  isDarkMode: boolean;
  onOpen: (name: string) => void;
  onReview?: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ProfileKind>('People');
  const [query, setQuery] = useState('');
  const profiles = useMemo(
    () => collectProfiles(
      documents,
      wikis,
      (name) => readTitleTags(graphSerialized, name).map((tag) => tag.title),
      (name) => canonicalProfileName(graphSerialized, name)
    ),
    [documents, wikis, graphSerialized]
  );
  const counts = Object.fromEntries(PROFILE_KINDS.map((item) => [item, profiles.filter((profile) => profile.kind === item).length])) as Record<ProfileKind, number>;
  const shown = profiles.filter((profile) => profile.kind === kind && profile.name.toLowerCase().includes(query.trim().toLowerCase()));
  const card = isDarkMode ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900';

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="w-full px-4 py-3 rounded-2xl bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest"
      >
        {open ? 'Close profile browser' : 'Review all profiles'}
      </button>
      {open && (
        <div className={`mt-4 p-4 border rounded-[2rem] space-y-4 ${card}`}>
          <label htmlFor="profile-browser-search" className="sr-only">Search profiles</label>
          <input
            id="profile-browser-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search profiles"
            className={`w-full p-2 rounded-xl text-sm border ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-white border-slate-200'}`}
          />
          <div role="tablist" aria-label="Profile types" className="flex flex-wrap gap-2">
            {PROFILE_KINDS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={kind === item}
                onClick={() => setKind(item)}
                className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase ${kind === item ? 'bg-indigo-600 text-white' : 'bg-slate-500/10'}`}
              >
                {item} ({counts[item]})
              </button>
            ))}
          </div>
          <ul className="space-y-3 max-h-[32rem] overflow-y-auto">
            {shown.length === 0 && <li className="text-xs text-slate-500">No profiles in {kind}.</li>}
            {shown.map((profile) => (
              <li key={profile.name} className={`p-3 rounded-2xl border ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-bold">{profile.name}</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => onOpen(profile.name)} className="text-[10px] font-bold uppercase underline">Open profile</button>
                    {onReview && (
                      <button type="button" onClick={() => onReview(profile.name)} className="text-[10px] font-bold uppercase underline">Level-2 review</button>
                    )}
                  </div>
                </div>
                <TitleTagEditor person={profile.name} serialized={graphSerialized} onGraphChange={onGraphChange} isDarkMode={isDarkMode} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

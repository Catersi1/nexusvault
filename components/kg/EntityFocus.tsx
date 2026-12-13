import React, { useMemo, useState } from 'react';
import type { DocumentData } from '../../types';
import type { SerializedGraphState } from '../../services/GraphService';
import { createLocalGraphStore } from '../../services/graphStore/localGraphStore';
import { filterGraphNodes } from '../../services/graphStore/filterGraphNodes';
import { evidencePassages } from '../../services/graphStore/evidencePassages';
import { buildEntityProfile } from '../../services/graphStore/entityProfile';

const TYPES = ['All', 'Person', 'Org', 'Gov', 'Other', 'Wiki'];

/** Filter the local graph and list the links around one entity. */
export function EntityFocus({
  serialized,
  documents = [],
  isDarkMode,
}: {
  serialized: SerializedGraphState | null;
  documents?: DocumentData[];
  isDarkMode: boolean;
}) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const store = useMemo(() => createLocalGraphStore(serialized), [serialized]);
  const matches = filterGraphNodes(store.snapshot().nodes, query, type).slice(0, 12);
  const selected = matches.find((node) => node.id === selectedId) || store.snapshot().nodes.find((node) => node.id === selectedId);
  const neighbors = selected ? store.neighbors(selected.id) : [];
  const passages = selected ? evidencePassages(documents, selected.label, selected.aliases) : [];
  const profile = selected ? buildEntityProfile(documents, selected.label, selected.aliases) : null;
  const byId = new Map(store.snapshot().nodes.map((node) => [node.id, node.label]));
  const field = `p-2 rounded-lg text-xs border ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-white border-slate-200'}`;

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <label className="text-[10px] font-bold uppercase text-slate-500">
          Focus
          <input value={query} onChange={(event) => setQuery(event.target.value)} className={`mt-1 block ${field}`} />
        </label>
        <label className="text-[10px] font-bold uppercase text-slate-500">
          Type
          <select value={type} onChange={(event) => setType(event.target.value)} className={`mt-1 block ${field}`}>
            {TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1">
        {matches.map((node) => (
          <button
            key={node.id}
            type="button"
            aria-pressed={selectedId === node.id}
            onClick={() => setSelectedId(node.id)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold ${selectedId === node.id ? 'bg-indigo-600 text-white' : 'bg-slate-700/40 text-slate-200'}`}
          >
            {node.label}
          </button>
        ))}
      </div>
      {selected?.aliasSource && (
        <p className="text-xs text-slate-400">
          Alias {selected.aliasSource}{typeof selected.aliasConfidence === 'number' ? `, ${Math.round(selected.aliasConfidence * 100)}%` : ''}: {(selected.aliases || []).join(', ')}
        </p>
      )}
      {selected && (
        <ul className="text-xs space-y-1">
          {neighbors.length === 0 && <li>No links from {selected.label}.</li>}
          {neighbors.map((edge) => {
            const otherId = edge.source === selected.id ? edge.target : edge.source;
            return (
              <li key={`${edge.source}-${edge.target}-${edge.type}`}>
                {byId.get(otherId) || otherId} — {edge.type}
                {edge.provenance ? ` · ${edge.provenance}` : ''}
                {typeof edge.confidence === 'number' ? ` ${Math.round(edge.confidence * 100)}%` : ''}
                {edge.evidence ? <span className="block text-slate-400">“{edge.evidence}”</span> : null}
              </li>
            );
          })}
        </ul>
      )}
      {profile && (profile.signals.length > 0 || profile.timeline.length > 0) && (
        <div className="text-xs space-y-1">
          {profile.signals.map((signal) => (
            <p key={`${signal.docTitle}-${signal.value}`}>{signal.category}: {signal.value} ({signal.docTitle})</p>
          ))}
          {profile.timeline.map((event) => (
            <p key={`${event.docTitle}-${event.date}-${event.event}`}>{event.date}: {event.event}</p>
          ))}
        </div>
      )}
      {selected && passages.length > 0 && (
        <ul className="text-xs space-y-1">
          {passages.map((passage) => (
            <li key={passage.docId}>
              <span className="font-bold">{passage.title}: </span>
              {passage.passage}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

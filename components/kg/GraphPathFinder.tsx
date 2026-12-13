import React, { useState } from 'react';
import type { SerializedGraphState } from '../../services/GraphService';
import { createLocalGraphStore } from '../../services/graphStore/localGraphStore';

/** Shortest local path between two names. Does not call a database. */
export function GraphPathFinder({
  serialized,
  isDarkMode,
}: {
  serialized: SerializedGraphState | null;
  isDarkMode: boolean;
}) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [labels, setLabels] = useState<string[]>([]);
  const [note, setNote] = useState('');

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const found = createLocalGraphStore(serialized).shortestPath(from, to);
        if (found.length === 0) {
          setLabels([]);
          setNote('No path in the local graph.');
          return;
        }
        setLabels(found.map((node) => node.label));
        setNote('');
      }}
    >
      <label className="text-[10px] font-bold uppercase text-slate-500">
        From
        <input
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          className={`mt-1 block p-2 rounded-lg text-xs border ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-white border-slate-200'}`}
        />
      </label>
      <label className="text-[10px] font-bold uppercase text-slate-500">
        To
        <input
          value={to}
          onChange={(event) => setTo(event.target.value)}
          className={`mt-1 block p-2 rounded-lg text-xs border ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-white border-slate-200'}`}
        />
      </label>
      <button type="submit" className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold">
        Find path
      </button>
      {labels.length > 0 && <p className="text-xs text-slate-300">{labels.join(' → ')}</p>}
      {note && <p className="text-xs text-slate-500" role="status">{note}</p>}
    </form>
  );
}

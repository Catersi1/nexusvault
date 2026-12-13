import React, { useState } from 'react';
import type { SerializedGraphState } from '../../services/GraphService';
import { recordEntityAlias } from '../../services/graphStore/entityAliases';

/** Record that two labels are one entity. The graph stays in the vault. */
export function EntityAliasForm({
  serialized,
  onGraphChange,
  isDarkMode,
}: {
  serialized: SerializedGraphState | null;
  onGraphChange?: (graph: SerializedGraphState) => void;
  isDarkMode: boolean;
}) {
  const [alias, setAlias] = useState('');
  const [canonical, setCanonical] = useState('');
  const [note, setNote] = useState('');
  const field = `mt-1 block p-2 rounded-lg text-xs border ${isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-white border-slate-200'}`;

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!alias.trim() || !canonical.trim()) return;
        const next = recordEntityAlias(serialized, alias, canonical);
        onGraphChange?.(next);
        setNote(`${alias.trim()} is saved as ${canonical.trim()}.`);
        setAlias('');
      }}
    >
      <label className="text-[10px] font-bold uppercase text-slate-500">
        Alias
        <input value={alias} onChange={(event) => setAlias(event.target.value)} className={field} />
      </label>
      <label className="text-[10px] font-bold uppercase text-slate-500">
        Same as
        <input value={canonical} onChange={(event) => setCanonical(event.target.value)} className={field} />
      </label>
      <button type="submit" className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold">
        Merge
      </button>
      {note && <p className="text-xs text-slate-400" role="status">{note}</p>}
    </form>
  );
}

import React, { useMemo, useState } from 'react';
import { deserializeGraph, type SerializedGraphState } from '../../services/GraphService';
import { recordEntityAlias, suggestCommaMerges, undoEntityAlias } from '../../services/graphStore/entityAliases';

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
  const [dismissed, setDismissed] = useState<string[]>([]);
  const graph = useMemo(() => deserializeGraph(serialized), [serialized]);
  const suggestions = useMemo(() => {
    const labels = graph ? graph.mapNodes((_id, attrs) => attrs.label || '') : [];
    return suggestCommaMerges(labels).filter((item) => !dismissed.includes(`${item.alias}|${item.canonical}`));
  }, [dismissed, graph]);
  const applied = useMemo(() => {
    const log = graph?.getAttribute('mergeUndo');
    if (!Array.isArray(log)) return [];
    return log.filter((entry): entry is { alias: string; canonical: string; source?: string; confidence?: number } =>
      !!entry && typeof entry === 'object' && typeof (entry as { alias?: string }).alias === 'string'
    );
  }, [graph]);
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
      <button
        type="button"
        onClick={() => {
          const graph = deserializeGraph(serialized);
          const log = graph?.getAttribute('mergeUndo');
          const last = Array.isArray(log) ? log[log.length - 1] as { alias?: string } : undefined;
          if (!last?.alias) {
            setNote('No confirmed merge to undo.');
            return;
          }
          onGraphChange?.(undoEntityAlias(serialized, last.alias));
          setNote(`Restored ${last.alias} as its own entity.`);
        }}
        className="px-3 py-2 rounded-lg border border-slate-500 text-xs font-bold"
      >
        Undo last merge
      </button>
      {applied.length > 0 && (
        <ul className="w-full text-xs space-y-1">
          {applied.map((entry) => (
            <li key={`${entry.alias}|${entry.canonical}`}>
              {entry.source === 'user' ? 'Confirmed' : 'Applied automatically'}: {entry.alias} → {entry.canonical}
              {typeof entry.confidence === 'number' ? ` (${Math.round(entry.confidence * 100)}%)` : ''}
            </li>
          ))}
        </ul>
      )}
      {suggestions.length > 0 && (
        <ul className="w-full text-xs space-y-1">
          {suggestions.map((item) => (
            <li key={`${item.alias}|${item.canonical}`} className="flex flex-wrap items-center gap-2">
              <span>Possible match still separate: {item.alias} and {item.canonical}.</span>
              <button
                type="button"
                onClick={() => {
                  onGraphChange?.(recordEntityAlias(serialized, item.alias, item.canonical));
                  setNote(`Confirmed ${item.alias} as ${item.canonical}.`);
                }}
                className="px-2 py-1 rounded bg-indigo-600 text-white"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setDismissed((current) => [...current, `${item.alias}|${item.canonical}`])}
                className="px-2 py-1 rounded border border-slate-500"
              >
                Not the same person
              </button>
            </li>
          ))}
        </ul>
      )}
      {note && <p className="text-xs text-slate-400" role="status">{note}</p>}
    </form>
  );
}

import type { ExtractedStructuredData } from '../../services/llmService';

export function OfflineLlmResultView({ data, isDarkMode }: { data: ExtractedStructuredData; isDarkMode: boolean }) {
  const { summary, entities, keyFacts, structuredFields, tables, rawInsights, raw } = data;
  const entitiesRecord = entities && !Array.isArray(entities) ? entities as Record<string, string[]> : null;
  const entitiesList = Array.isArray(entities) ? entities as { name: string; type: string }[] : null;
  const hasEntities = entitiesRecord ? Object.values(entitiesRecord).some(arr => arr?.length > 0) : (entitiesList?.length ?? 0) > 0;
  const hasStructured = summary || hasEntities || (keyFacts && keyFacts.length > 0) || (structuredFields && Object.keys(structuredFields).length > 0) || (tables && tables.length > 0) || rawInsights;
  return (
    <div className="space-y-4 text-sm">
      {summary && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Summary</p>
          <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>{summary}</p>
        </div>
      )}
      {entitiesRecord && Object.entries(entitiesRecord).map(([type, arr]) => (arr?.length ? (
        <div key={type}>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">{type}</p>
          <div className="flex flex-wrap gap-2">
            {arr.map((name, i) => (
              <span key={i} className={`px-2 py-1 rounded-lg text-[10px] font-bold ${isDarkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-800'}`}>
                {name}
              </span>
            ))}
          </div>
        </div>
      ) : null))}
      {entitiesList && entitiesList.length > 0 && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Entities</p>
          <div className="flex flex-wrap gap-2">
            {entitiesList.map((e, i) => (
              <span key={i} className={`px-2 py-1 rounded-lg text-[10px] font-bold ${isDarkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-800'}`}>
                {e.name} <span className="text-slate-500">({e.type})</span>
              </span>
            ))}
          </div>
        </div>
      )}
      {keyFacts && keyFacts.length > 0 && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Key facts</p>
          <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
            {keyFacts.map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        </div>
      )}
      {structuredFields && Object.keys(structuredFields).length > 0 && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Structured fields</p>
          <pre className={`p-3 rounded-xl text-[10px] overflow-x-auto ${isDarkMode ? 'bg-slate-950 text-slate-300' : 'bg-slate-50 text-slate-700'}`}>
            {JSON.stringify(structuredFields, null, 2)}
          </pre>
        </div>
      )}
      {tables && tables.length > 0 && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Tables</p>
          <pre className={`p-3 rounded-xl text-[10px] overflow-x-auto ${isDarkMode ? 'bg-slate-950 text-slate-300' : 'bg-slate-50 text-slate-700'}`}>
            {JSON.stringify(tables, null, 2)}
          </pre>
        </div>
      )}
      {rawInsights && (
        <div>
          <p className="text-[9px] font-black uppercase text-slate-500 mb-1">Raw insights</p>
          <p className={isDarkMode ? 'text-slate-400' : 'text-slate-600'}>{rawInsights}</p>
        </div>
      )}
      {!hasStructured && raw && (
        <div className="space-y-2">
          {raw.startsWith('Error:') || raw.toLowerCase().includes('failed') ? (
            <p className="text-[9px] font-black uppercase text-rose-500">Offline LLM error</p>
          ) : null}
          <pre className={`p-3 rounded-xl text-[10px] overflow-x-auto whitespace-pre-wrap ${isDarkMode ? 'bg-slate-950 text-slate-300' : 'bg-slate-50 text-slate-700'}`}>{raw}</pre>
        </div>
      )}
    </div>
  );
}
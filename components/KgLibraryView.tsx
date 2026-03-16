/**
 * Knowledge Graph Library view.
 * Load the JSON exported by the kg_extractor Python tool (--output_json) to view
 * extracted nodes and relationships in a searchable, spreadsheet-style layout.
 */

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { Upload, Search, Network, FileJson, Trash2 } from 'lucide-react';

const STORAGE_KEY = 'nexus_kg_graph';

interface KgNode {
  id?: string;
  type?: string;
  name?: string;
  source_file?: string;
}

interface KgRelationship {
  source?: string;
  target?: string;
  type?: string;
  source_file?: string;
}

interface KgGraph {
  nodes: KgNode[];
  relationships: KgRelationship[];
}

interface Props {
  isDarkMode: boolean;
}

export default function KgLibraryView({ isDarkMode }: Props) {
  const [graph, setGraph] = useState<KgGraph | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as KgGraph;
      if (parsed?.nodes?.length || parsed?.relationships?.length) return parsed;
      return null;
    } catch {
      return null;
    }
  });
  const [nodeSearch, setNodeSearch] = useState('');
  const [relSearch, setRelSearch] = useState('');
  const [activeTable, setActiveTable] = useState<'nodes' | 'relationships'>('nodes');
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (graph) return;
    fetch('/kg_graph.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const nodes = Array.isArray(data.nodes) ? data.nodes : [];
        const relationships = Array.isArray(data.relationships) ? data.relationships : [];
        if (!nodes.length && !relationships.length) return;
        const g = { nodes, relationships } as any;
        setGraph(g);
        localStorage.setItem('nexus_kg_graph', JSON.stringify(g));
      })
      .catch(() => {});
  }, [graph]);

  const saveToStorage = useCallback((g: KgGraph | null) => {
    if (g) localStorage.setItem(STORAGE_KEY, JSON.stringify(g));
    else localStorage.removeItem(STORAGE_KEY);
  }, []);

  const handleFileLoad = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = reader.result as string;
          const parsed = JSON.parse(text) as KgGraph;
          const nodes = Array.isArray(parsed?.nodes) ? parsed.nodes : [];
          const relationships = Array.isArray(parsed?.relationships) ? parsed.relationships : [];
          const g: KgGraph = { nodes, relationships };
          setGraph(g);
          saveToStorage(g);
        } catch (err) {
          console.error('Invalid KG JSON:', err);
          alert('Invalid JSON. Use the file exported by kg_extractor (--output_json).');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [saveToStorage]
  );

  const clearGraph = useCallback(() => {
    setGraph(null);
    saveToStorage(null);
    setNodeSearch('');
    setRelSearch('');
  }, [saveToStorage]);

  const filteredNodes = useMemo(() => {
    if (!graph?.nodes.length) return [];
    const q = nodeSearch.trim().toLowerCase();
    if (!q) return graph.nodes;
    return graph.nodes.filter(
      (n) =>
        (n.name ?? '').toLowerCase().includes(q) ||
        (n.type ?? '').toLowerCase().includes(q) ||
        (n.id ?? '').toLowerCase().includes(q) ||
        (n.source_file ?? '').toLowerCase().includes(q)
    );
  }, [graph?.nodes, nodeSearch]);

  const filteredRels = useMemo(() => {
    if (!graph?.relationships.length) return [];
    const q = relSearch.trim().toLowerCase();
    if (!q) return graph.relationships;
    return graph.relationships.filter(
      (r) =>
        (r.source ?? '').toLowerCase().includes(q) ||
        (r.target ?? '').toLowerCase().includes(q) ||
        (r.type ?? '').toLowerCase().includes(q) ||
        (r.source_file ?? '').toLowerCase().includes(q)
    );
  }, [graph?.relationships, relSearch]);

  const base = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200';
  const card = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-slate-200';
  const input = isDarkMode
    ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400';
  const tableHead = isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600';
  const tableRow = isDarkMode ? 'hover:bg-slate-800/70' : 'hover:bg-slate-50';

  return (
    <div className={`flex-1 flex flex-col overflow-hidden ${base}`}>
      <div className="flex-shrink-0 flex items-center justify-between gap-4 p-4 border-b border-slate-700/50">
        <div className="flex items-center gap-3">
          <button
            onClick={() => fileInputRef.current?.click()}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${card} text-sm font-medium transition-colors`}
          >
            <FileJson size={16} />
            Load another file
          </button>
          <button
            onClick={clearGraph}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${card} text-sm font-medium text-rose-500 hover:bg-rose-500/10 transition-colors`}
          >
            <Trash2 size={16} />
            Clear
          </button>
        </div>
        <span className="text-sm opacity-70">
          {(graph?.nodes ?? []).length} nodes · {(graph?.relationships ?? []).length} relationships
        </span>
      </div>
      <input ref={fileInputRef} type="file" accept=".json" onChange={handleFileLoad} className="hidden" />

      <div className="flex-shrink-0 flex gap-2 p-2 border-b border-slate-700/30">
        <button
          onClick={() => setActiveTable('nodes')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTable === 'nodes' ? 'bg-indigo-600 text-white' : isDarkMode ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-200'}`}
        >
          Nodes
        </button>
        <button
          onClick={() => setActiveTable('relationships')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTable === 'relationships' ? 'bg-indigo-600 text-white' : isDarkMode ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-200'}`}
        >
          Relationships
        </button>
      </div>

      <div className="flex-1 flex flex-col min-h-0 p-4">
        {activeTable === 'nodes' && (
          <>
            <div className="flex-shrink-0 flex items-center gap-2 mb-3">
              <Search size={18} className="opacity-60" />
              <input
                type="text"
                placeholder="Search nodes (name, type, id, source file)..."
                value={nodeSearch}
                onChange={(e) => setNodeSearch(e.target.value)}
                className={`flex-1 max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm">
                <thead className={`sticky top-0 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">ID</th>
                    <th className="px-4 py-3 font-semibold">Source file</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredNodes.map((n, i) => (
                    <tr key={i} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-medium">{n.name ?? '—'}</td>
                      <td className="px-4 py-2">{n.type ?? '—'}</td>
                      <td className="px-4 py-2 opacity-70">{n.id ?? '—'}</td>
                      <td className="px-4 py-2 opacity-70">{n.source_file ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredNodes.length && (
                <div className="p-8 text-center opacity-60">No nodes match the search.</div>
              )}
            </div>
          </>
        )}
        {activeTable === 'relationships' && (
          <>
            <div className="flex-shrink-0 flex items-center gap-2 mb-3">
              <Search size={18} className="opacity-60" />
              <input
                type="text"
                placeholder="Search relationships (source, target, type, source file)..."
                value={relSearch}
                onChange={(e) => setRelSearch(e.target.value)}
                className={`flex-1 max-w-md px-3 py-2 rounded-lg border text-sm ${input}`}
              />
            </div>
            <div className={`flex-1 overflow-auto rounded-xl border ${card}`}>
              <table className="w-full text-left text-sm">
                <thead className={`sticky top-0 ${tableHead}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Source</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Target</th>
                    <th className="px-4 py-3 font-semibold">Source file</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRels.map((r, i) => (
                    <tr key={i} className={`border-t border-slate-700/30 ${tableRow}`}>
                      <td className="px-4 py-2 font-medium">{r.source ?? '—'}</td>
                      <td className="px-4 py-2">{r.type ?? '—'}</td>
                      <td className="px-4 py-2 font-medium">{r.target ?? '—'}</td>
                      <td className="px-4 py-2 opacity-70">{r.source_file ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredRels.length && (
                <div className="p-8 text-center opacity-60">No relationships match the search.</div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

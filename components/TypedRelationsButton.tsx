import React, { useState } from 'react';
import { GitBranch } from 'lucide-react';
import type { DocumentData } from '../types';
import type { SerializedGraphState } from '../services/GraphService';
import { addFromAiRelations, deserializeGraph, serializeGraph, createGraph } from '../services/GraphService';
import { documentsForTypedRelations, extractTypedRelationsWithChat } from '../pipeline/typedRelations';
import { getLLMProvider, getOllamaModel, LOCAL_OLLAMA_MESSAGE, ollamaChat, ollamaRunsHere } from '../services/ollamaService';

interface Props {
  documents: DocumentData[];
  graphSerialized: SerializedGraphState | null;
  onGraphChange?: (graph: SerializedGraphState | null) => void;
  isDarkMode: boolean;
}

/** Asks Ollama for employed-by style links only after the user clicks. */
const TypedRelationsButton: React.FC<Props> = ({ documents, graphSerialized, onGraphChange, isDarkMode }) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const run = async () => {
    if (busy) return;
    setMessage('');
    if (getLLMProvider() !== 'ollama') {
      setMessage('Choose Ollama in Settings. This step stays on this machine.');
      return;
    }
    const batch = documentsForTypedRelations(documents);
    if (batch.length === 0) {
      setMessage('Process a document so the vault has text first.');
      return;
    }
    setBusy(true);
    try {
      const graph = deserializeGraph(graphSerialized) ?? createGraph();
      let found = 0;
      for (const doc of batch) {
        const relations = await extractTypedRelationsWithChat(doc, (prompt) => ollamaChat(getOllamaModel(), prompt));
        found += relations.length;
        addFromAiRelations(graph, relations, doc.id);
      }
      onGraphChange?.(serializeGraph(graph));
      setMessage(found === 0 ? 'No typed relationships in these documents.' : `Recorded ${found} typed relationship${found === 1 ? '' : 's'}.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-[9px] font-black uppercase border transition-all disabled:opacity-60 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-indigo-500' : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400'}`}
      >
        <GitBranch size={14} />
        {busy ? 'Asking Ollama…' : 'Typed links from Ollama'}
      </button>
      <p className="text-[8px] text-slate-500">Opt-in. Reads up to three documents already on this machine. Does not run during Process.</p>
      {!ollamaRunsHere() && <p className="text-[8px] text-amber-400" role="status">{LOCAL_OLLAMA_MESSAGE}</p>}
      {message && <p className="text-[8px] text-indigo-400" role="status">{message}</p>}
    </div>
  );
};

export default TypedRelationsButton;

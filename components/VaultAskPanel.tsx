import React, { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import type { DocumentData } from '../types';
import type { SerializedGraphState } from '../services/GraphService';
import { askVaultWithChat } from '../pipeline/vaultAsk';
import { graphLinesForQuestion } from '../services/graphStore/graphQuestionContext';
import { getLLMProvider, getOllamaModel, LOCAL_OLLAMA_MESSAGE, ollamaChat, ollamaRunsHere } from '../services/ollamaService';

interface Props {
  documents: DocumentData[];
  graphSerialized?: SerializedGraphState | null;
  isDarkMode: boolean;
}

/** Question box that calls the local Ollama model only after the user submits. */
const VaultAskPanel: React.FC<Props> = ({ documents, graphSerialized = null, isDarkMode }) => {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [citations, setCitations] = useState<Array<{ docId: string; title: string }>>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const card = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';

  const ask = async () => {
    const trimmed = question.trim();
    if (!trimmed || busy) return;
    setError('');
    setAnswer('');
    setCitations([]);
    if (getLLMProvider() !== 'ollama') {
      setError('This question stays on this machine. Choose Ollama in Settings, then ask again.');
      return;
    }
    setBusy(true);
    try {
      const graphLines = graphLinesForQuestion(graphSerialized, trimmed);
      const result = await askVaultWithChat(trimmed, documents, (prompt) => ollamaChat(getOllamaModel(), prompt), graphLines);
      setAnswer(result.answer);
      setCitations(result.citations);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`p-6 rounded-3xl border ${card}`} aria-labelledby="vault-ask-heading">
      <div className="flex items-center gap-3 mb-4">
        <MessageSquare size={18} className="text-indigo-500" />
        <h3 id="vault-ask-heading" className="text-sm font-black uppercase tracking-widest">Ask the vault</h3>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Ollama answers from text and links already in the vault, and cites the source document. Nothing is sent unless you ask.
      </p>
      {!ollamaRunsHere() && <p className="text-xs text-amber-400 mb-4" role="status">{LOCAL_OLLAMA_MESSAGE}</p>}
      <label htmlFor="vault-ask-question" className="sr-only">Question for the vault</label>
      <textarea
        id="vault-ask-question"
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
        rows={3}
        className={`w-full p-3 rounded-xl text-sm border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}
        placeholder="What did the documents say about Harbor Foundation?"
      />
      <button
        type="button"
        onClick={ask}
        disabled={busy || !question.trim()}
        className="mt-3 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold disabled:opacity-50"
      >
        {busy ? 'Asking Ollama…' : 'Ask locally'}
      </button>
      {error && <p className="mt-3 text-xs text-rose-400" role="alert">{error}</p>}
      {answer && (
        <div className="mt-4 space-y-3">
          <p className="text-sm whitespace-pre-wrap">{answer}</p>
          {citations.length > 0 && (
            <ul className="text-xs text-slate-400 space-y-1">
              {citations.map((citation) => (
                <li key={citation.docId}>Source: {citation.title}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

export default VaultAskPanel;

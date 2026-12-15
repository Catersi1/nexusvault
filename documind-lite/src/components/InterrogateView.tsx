import { useState, type FormEvent } from 'react'
import { askLocal, docContext, downloadJson, uid } from '../lib/workspace'
import { parserStatusName } from '../lib/providers'
import type { ProjectState, WorkspaceDoc, WorkspaceSettings } from '../types'

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
}

const PRESETS = [
  'Who are the main actors in this vault?',
  'What dates and deadlines matter?',
  'What contradictions or gaps do you see?',
  'Summarize the strongest evidence in the vault.',
]

export function InterrogateView({ docs, project, setProject, settings }: Props) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const who = parserStatusName(settings.mode, settings.model)

  const turns = project.interrogateTurns

  const localAnswer = (q: string) => {
    const keywords = q.toLowerCase().split(/\W+/).filter((w) => w.length > 3)
    const hits: { text: string; fileName: string; score: number }[] = []
    for (const doc of docs) {
      const sentences = (doc.text ?? '').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
      for (const sentence of sentences) {
        const lower = sentence.toLowerCase()
        const score = keywords.filter((w) => lower.includes(w)).length
        if (score > 0) hits.push({ text: sentence, fileName: doc.file.name, score })
      }
    }
    hits.sort((a, b) => b.score - a.score || a.fileName.localeCompare(b.fileName))
    if (hits.length === 0) return 'No sentence in the documents matched that question. Try broader keywords or turn on AI.'
    return hits.slice(0, 6).map((h) => `${h.fileName}: ${h.text}`).join('\n\n')
  }

  const ask = async (e: FormEvent) => {
    e.preventDefault()
    const q = question.trim()
    if (!q || busy) return
    setBusy(true)
    let answer = ''
    let source = 'Local search'
    try {
      if (settings.useAI && settings.model) {
        const context = [
          'CASE FACTS:',
          project.caseLogic.facts.join('\n') || '(none)',
          'CASE ACTORS:',
          project.caseLogic.actors.join('\n') || '(none)',
          'DOCUMENTS:',
          docs.map((doc) => docContext(doc, 12000)).join('\n\n').slice(0, 30000),
        ].join('\n\n')
        const generated = await askLocal(
          settings,
          'You are a document interrogation assistant. Answer the user’s question using only the supplied context. Cite file names when possible; if the context does not contain the answer, say so.',
          `Question: ${q}\n\n${context}`,
        )
        if (generated.trim()) {
          answer = generated.trim()
          source = who
        }
      }
      if (!answer) {
        answer = localAnswer(q)
        source = 'Keyword search'
      }
    } catch (e) {
      answer = `${who} could not answer: ${e instanceof Error ? e.message : 'unknown error'}`
      source = who
    } finally {
      setBusy(false)
    }
    const turn = {
      id: uid(),
      question: q,
      answer,
      source,
      timestamp: new Date().toISOString(),
    }
    setProject((prev) => ({
      ...prev,
      interrogateTurns: [turn, ...prev.interrogateTurns].slice(0, 100),
      updatedAt: new Date().toISOString(),
    }))
    setQuestion('')
  }

  const clearTurns = () => {
    setProject((prev) => ({ ...prev, interrogateTurns: [], updatedAt: new Date().toISOString() }))
  }

  return (
    <div className="workspace-page">
      <div className="card interrogate-card">
        <div className="card-head">
          <div>
            <h4>Interrogate the Vault</h4>
            <span className="muted tiny">
              {docs.length} documents · {turns.length} question{turns.length === 1 ? '' : 's'} ·{' '}
              {settings.useAI && settings.model ? who : 'keyword search'}
            </span>
          </div>
          <div className="row">
            <button className="btn small ghost" onClick={() => downloadJson('documind-interrogation.json', turns)}>
              Export transcript
            </button>
            <button className="btn small ghost" onClick={clearTurns} disabled={turns.length === 0}>
              Clear history
            </button>
          </div>
        </div>

        <form className="stack-form" onSubmit={ask}>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask anything about the vault: people, dates, contradictions, amounts, next steps…"
            rows={4}
          />
          <div className="row">
            <button className="btn" disabled={busy || !question.trim()}>
              {busy ? 'Interrogating…' : 'Ask'}
            </button>
            <span className="muted tiny">
              {settings.useAI && settings.model ? `${who} is ready` : 'Keyword search (turn on AI for fuller answers)'}
            </span>
          </div>
        </form>

        <div className="preset-row">
          {PRESETS.map((preset) => (
            <button key={preset} className="btn tiny ghost" onClick={() => setQuestion(preset)}>
              {preset}
            </button>
          ))}
        </div>

        {turns.length === 0 ? (
          <div className="empty-inline">
            <h5>No questions yet</h5>
            <p className="muted tiny">Ask a question or try a preset. Answers are stored in this browser’s project.</p>
          </div>
        ) : (
          <div className="turn-list">
            {turns.map((turn) => (
              <article className="turn" key={turn.id}>
                <div className="turn-head">
                  <b>Q: {turn.question}</b>
                  <span className="chip">{turn.source}</span>
                  <span className="muted tiny">{new Date(turn.timestamp).toLocaleString()}</span>
                </div>
                <pre className="turn-answer">{turn.answer}</pre>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
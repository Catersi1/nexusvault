import { useMemo, useState, type FormEvent } from 'react'
import { askLocal, docContext, downloadJson } from '../lib/workspace'
import { parserStatusName } from '../lib/providers'
import { entityKey } from '../lib/entityClean'
import { caseStats, evidenceFor, type EvidenceHit } from '../lib/caseGraph'
import type { ProjectState, WorkspaceDoc, WorkspaceSettings } from '../types'

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function CaseLogicView({ docs, project, setProject, settings }: Props) {
  const [synthesis, setSynthesis] = useState('')
  const [busy, setBusy] = useState(false)
  const [evidenceKeyword, setEvidenceKeyword] = useState('')
  const [evidenceItems, setEvidenceItems] = useState<EvidenceHit[]>([])
  const [factDraft, setFactDraft] = useState('')
  const [actorDraft, setActorDraft] = useState('')

  const logic = project.caseLogic
  const facts = logic.facts
  const actors = logic.actors

  /** What the parsed documents contain, versus what a person has kept on the case. */
  const stats = useMemo(() => caseStats(project, docs), [project, docs])

  const keywordItems = useMemo(() => {
    const values = new Set<string>()
    for (const fact of facts) values.add(fact)
    for (const actor of actors) values.add(actor)
    for (const fact of stats.factsToKeep.slice(0, 60)) values.add(fact.text)
    for (const actor of stats.actorsToKeep.slice(0, 40)) values.add(actor.name)
    return [...values].filter((value) => value.trim().length > 2).slice(0, 80)
  }, [actors, facts, stats])

  const updateLogic = (patch: Partial<ProjectState['caseLogic']>) => {
    setProject((prev) => ({ ...prev, caseLogic: { ...prev.caseLogic, ...patch }, updatedAt: new Date().toISOString() }))
  }

  const addFact = (e: FormEvent) => {
    e.preventDefault()
    const value = factDraft.trim()
    if (!value) return
    updateLogic({ facts: [...facts, value] })
    setFactDraft('')
  }

  const addActor = (e: FormEvent) => {
    e.preventDefault()
    const value = actorDraft.trim()
    if (!value) return
    updateLogic({ actors: [...actors, value] })
    setActorDraft('')
  }

  const removeFact = (value: string) => updateLogic({ facts: facts.filter((f) => f !== value) })
  const removeActor = (value: string) => updateLogic({ actors: actors.filter((a) => a !== value) })

  /** Keep every fact and actor the documents yielded, in one action. */
  const sourceVault = () => {
    const factValues = new Set(facts)
    for (const fact of stats.factsToKeep) factValues.add(fact.text)
    const actorValues = new Set(actors)
    // People, organizations and places — the old version only ever added signal values.
    for (const actor of stats.actorsToKeep) actorValues.add(actor.name)
    updateLogic({ facts: [...factValues], actors: [...actorValues] })
  }

  const keepFact = (text: string) => {
    if (facts.some((fact) => fact.toLowerCase() === text.toLowerCase())) return
    updateLogic({ facts: [...facts, text] })
  }

  const keepActor = (name: string) => {
    if (actors.some((actor) => entityKey(actor) === entityKey(name))) return
    updateLogic({ actors: [...actors, name] })
  }

  const showEvidence = (keyword: string) => {
    setEvidenceKeyword(keyword)
    setEvidenceItems(evidenceFor(docs, keyword, 25))
  }

  const highlight = (text: string) => {
    if (keywordItems.length === 0) return text
    const pattern = new RegExp(`(${keywordItems.map(escapeRegExp).join('|')})`, 'gi')
    const parts = text.split(pattern)
    return parts.map((part, i) =>
      i % 2 === 1 ? (
        <button
          key={`${part}-${i}`}
          className="keyword-hit"
          title="Show evidence"
          onClick={() => showEvidence(part)}
        >
          {part}
        </button>
      ) : (
        <span key={`${part}-${i}`}>{part}</span>
      ),
    )
  }

  const synthesize = async () => {
    setBusy(true)
    setSynthesis('')
    try {
      const context = [
        'CASE HYPOTHESIS:',
        logic.hypothesis || '(none)',
        'AI HYPOTHESIS:',
        logic.aiHypothesis || '(none)',
        'FACTS:',
        facts.join('\n') || '(none)',
        'ACTORS:',
        actors.join('\n') || '(none)',
        'DOCUMENT EVIDENCE:',
        docs.map((doc) => docContext(doc, 10000)).join('\n\n').slice(0, 30000),
      ].join('\n\n')
      const generated = await askLocal(
        settings,
        'You are an investigative case analyst. Synthesize a clear working hypothesis from the facts, actors, and document evidence. Identify supporting evidence, contradictions, and the next checks. Do not invent facts that are not in the context.',
        `Synthesize the case.\n\n${context}`,
      )
      setSynthesis(
        generated.trim() ||
          `${parserStatusName(settings.mode, settings.model)} did not return an answer. Add facts and actors from the vault, then try again.`,
      )
      if (generated.trim()) {
        updateLogic({ aiHypothesis: generated.trim() })
      }
    } finally {
      setBusy(false)
    }
  }

  const useSynthesis = () => {
    if (!synthesis.trim()) return
    updateLogic({ hypothesis: synthesis.trim() })
  }

  return (
    <div className="workspace-page">
      <div className="card case-card">
        <div className="card-head">
          <div>
            <h4>Case Logic</h4>
            <span className="muted tiny">
              {facts.length} facts kept · {stats.factsFound} found in your documents · {actors.length} actors kept ·{' '}
              {stats.actorsFound} found · {docs.length} documents
            </span>
          </div>
          <div className="row">
            <button className="btn small" onClick={() => void synthesize()} disabled={busy}>
              {busy ? 'Synthesizing…' : 'AI synthesize'}
            </button>
            <button className="btn small ghost" onClick={sourceVault}>
              Source from vault
            </button>
            <button
              className="btn small ghost"
              onClick={() => downloadJson('documind-case-logic.json', project.caseLogic)}
            >
              Export case
            </button>
          </div>
        </div>

        <div className="case-grid">
          <section className="case-panel">
            <h5>Working hypothesis</h5>
            <textarea
              value={logic.hypothesis}
              onChange={(e) => updateLogic({ hypothesis: e.target.value })}
              placeholder="State the theory the documents should support or contradict…"
              rows={6}
            />
            <div className="row">
              <button className="btn tiny" onClick={useSynthesis} disabled={!synthesis.trim()}>
                Use synthesis
              </button>
              <span className="muted tiny">Click highlighted terms to see evidence.</span>
            </div>
            <div className="hypothesis-paper">{highlight(logic.hypothesis || 'No hypothesis yet.')}</div>
            {synthesis && (
              <div className="synthesis-box">
                <b>AI synthesis</b>
                <pre>{synthesis}</pre>
              </div>
            )}
          </section>

          <section className="case-panel">
            <h5>AI hypothesis</h5>
            <p className="muted tiny">
              {logic.aiHypothesis
                ? logic.aiHypothesis
                : 'Run AI synthesize to generate a working theory from the vault and case facts.'}
            </p>
            <div className="row">
              <button className="btn tiny" onClick={() => void synthesize()} disabled={busy}>
                Regenerate
              </button>
              <button
                className="btn tiny ghost"
                onClick={() => updateLogic({ aiHypothesis: '' })}
                disabled={!logic.aiHypothesis}
              >
                Clear
              </button>
            </div>
          </section>

          <section className="case-panel">
            <h5>Facts ({facts.length})</h5>
            <form className="inline-form" onSubmit={addFact}>
              <input value={factDraft} onChange={(e) => setFactDraft(e.target.value)} placeholder="Add a sourced fact" />
              <button className="btn tiny">Add</button>
            </form>
            <ul className="case-list">
              {facts.length === 0 && <li className="muted">Nothing kept yet — the found list below is what your documents state.</li>}
              {facts.map((fact) => (
                <li key={fact}>
                  <span>{highlight(fact)}</span>
                  <button className="btn tiny ghost" onClick={() => removeFact(fact)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {stats.factsToKeep.length > 0 && (
              <details className="case-found" open>
                <summary>Found in your documents ({stats.factsToKeep.length})</summary>
                <ul className="case-list">
                  {stats.factsToKeep.slice(0, 40).map((fact) => (
                    <li key={`${fact.docName}-${fact.text}`}>
                      <button className="keyword-hit" title="Show where this came from" onClick={() => showEvidence(fact.text)}>
                        {fact.text}
                      </button>
                      <span className="muted tiny"> · {fact.kind} · {fact.docName}</span>
                      <button className="btn tiny" onClick={() => keepFact(fact.text)}>
                        Keep
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <section className="case-panel">
            <h5>Actors ({actors.length})</h5>
            <form className="inline-form" onSubmit={addActor}>
              <input value={actorDraft} onChange={(e) => setActorDraft(e.target.value)} placeholder="Add an actor" />
              <button className="btn tiny">Add</button>
            </form>
            <ul className="case-list">
              {actors.length === 0 && <li className="muted">Nothing kept yet — the found list below comes from your documents.</li>}
              {actors.map((actor) => (
                <li key={actor}>
                  <span>{highlight(actor)}</span>
                  <button className="btn tiny ghost" onClick={() => removeActor(actor)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {stats.actorsToKeep.length > 0 && (
              <details className="case-found" open>
                <summary>Found in your documents ({stats.actorsToKeep.length})</summary>
                <ul className="case-list">
                  {stats.actorsToKeep.slice(0, 40).map((actor) => (
                    <li key={actor.name}>
                      <button className="keyword-hit" title="Show where this came from" onClick={() => showEvidence(actor.name)}>
                        {actor.name}
                      </button>
                      <span className="muted tiny">
                        {' '}
                        · {actor.kind} · {actor.docs} document{actor.docs === 1 ? '' : 's'}
                      </span>
                      <button className="btn tiny" onClick={() => keepActor(actor.name)}>
                        Keep
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>

        {evidenceKeyword && (
          <div className="evidence-panel">
            <div className="card-head">
              <h5>Evidence · “{evidenceKeyword}”</h5>
              <button className="btn tiny ghost" onClick={() => { setEvidenceKeyword(''); setEvidenceItems([]) }}>
                Close
              </button>
            </div>
            {evidenceItems.length === 0 ? (
              <p className="muted tiny">No direct matches in the current vault.</p>
            ) : (
              <ul className="case-evidence">
                {evidenceItems.map((hit, i) => (
                  <li key={`${hit.docName}-${hit.kind}-${i}`}>
                    <span className="chip">{hit.kind}</span> <b className="break">{hit.text}</b>
                    {hit.excerpt && <p className="muted tiny">{hit.excerpt}</p>}
                    <span className="muted tiny">{hit.docName}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  )
}